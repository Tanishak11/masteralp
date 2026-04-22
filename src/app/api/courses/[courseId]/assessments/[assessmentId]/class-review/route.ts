import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { aggregateAssessmentResults } from "@/lib/services/class-review-aggregator";
import { getGenerationAIProvider } from "@/lib/ai/provider";
import { logEvent } from "@/lib/services/events";

// ───────────────────────────────────────────────────────────────────────────
//  GET    /api/courses/[courseId]/assessments/[assessmentId]/class-review
//         → { review: AssessmentClassReview | null }
//
//  POST   /api/courses/[courseId]/assessments/[assessmentId]/class-review
//         Streams generation progress as Server-Sent Events, following the
//         same pattern as /api/courses/.../assessments/generate. Body:
//           { focus: { hardestQuestions, misconceptions, conceptRecap,
//                      discussionPrompts },
//             length: "short" | "full",
//             promptAddendum?: string }
//
//  Events: `stage` (progress), `complete` (final payload with reviewId),
//          `error` (failure).
// ───────────────────────────────────────────────────────────────────────────

interface FocusConfig {
  hardestQuestions: boolean;
  misconceptions: boolean;
  conceptRecap: boolean;
  discussionPrompts: boolean;
}

interface GenerateBody {
  focus: FocusConfig;
  length: "short" | "full";
  promptAddendum?: string;
}

const MAX_ADDENDUM_CHARS = 500;

// ── Helpers ────────────────────────────────────────────────────────────────

async function ensureProfessorOwnsAssessment(
  userId: string,
  courseId: string,
  assessmentId: string
) {
  const assessment = await db.assessment.findFirst({
    where: {
      id: assessmentId,
      courseId,
      course: { professorId: userId },
    },
    select: {
      id: true,
      title: true,
      type: true,
      instructions: true,
    },
  });
  return assessment;
}

// ── GET ────────────────────────────────────────────────────────────────────

export async function GET(
  _req: Request,
  {
    params,
  }: {
    params: Promise<{ courseId: string; assessmentId: string }>;
  }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;
  const { courseId, assessmentId } = await params;

  const assessment = await ensureProfessorOwnsAssessment(
    userId,
    courseId,
    assessmentId
  );
  if (!assessment) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const review = await db.assessmentClassReview.findFirst({
    where: { assessmentId },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ review });
}

// ── POST (SSE) ─────────────────────────────────────────────────────────────

export async function POST(
  req: Request,
  {
    params,
  }: {
    params: Promise<{ courseId: string; assessmentId: string }>;
  }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;
  const { courseId, assessmentId } = await params;

  const assessment = await ensureProfessorOwnsAssessment(
    userId,
    courseId,
    assessmentId
  );
  if (!assessment) {
    return NextResponse.json({ error: "Assessment not found" }, { status: 404 });
  }

  let body: GenerateBody;
  try {
    body = (await req.json()) as GenerateBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Minimal validation — surface a real 400 before opening the stream.
  const focus: FocusConfig = {
    hardestQuestions: body.focus?.hardestQuestions ?? true,
    misconceptions: body.focus?.misconceptions ?? true,
    conceptRecap: body.focus?.conceptRecap ?? true,
    discussionPrompts: body.focus?.discussionPrompts ?? true,
  };
  const length: "short" | "full" =
    body.length === "full" ? "full" : "short";
  const promptAddendum = (body.promptAddendum ?? "")
    .toString()
    .slice(0, MAX_ADDENDUM_CHARS)
    .trim();

  const anyFocus =
    focus.hardestQuestions ||
    focus.misconceptions ||
    focus.conceptRecap ||
    focus.discussionPrompts;
  if (!anyFocus) {
    return NextResponse.json(
      { error: "Pick at least one focus section." },
      { status: 400 }
    );
  }

  const aggregate = await aggregateAssessmentResults(assessmentId);
  if (aggregate.attemptCount === 0) {
    return NextResponse.json(
      {
        error:
          "No graded submissions yet. Wait for at least one student to submit before generating a class review.",
      },
      { status: 400 }
    );
  }

  const { provider, model } = getGenerationAIProvider();

  // Create the row up front so the client can poll/fetch it even if the
  // stream drops mid-generation.
  const review = await db.assessmentClassReview.create({
    data: {
      assessmentId,
      generatedBy: userId,
      status: "GENERATING",
      content: undefined,
      config: {
        focus,
        length,
        promptAddendum: promptAddendum || null,
      } as unknown as object,
      statsSnapshot: {
        attemptCount: aggregate.attemptCount,
        avgScore: aggregate.avgScore,
        signals: aggregate.signals,
        signalPct: aggregate.signalPct,
        weakConcepts: aggregate.weakConcepts,
        weakTopics: aggregate.weakTopics,
        topErrorTypes: aggregate.topErrorTypes,
      } as unknown as object,
      attemptCount: aggregate.attemptCount,
      model,
    },
  });

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      };

      try {
        send("stage", { stage: "aggregating", label: "Aggregating class results" });

        // Feed only what matters: cap to the top 20 hardest questions.
        const hardest = aggregate.questionStats.slice(0, 20).map((q) => ({
          prompt: q.prompt,
          accuracy: q.accuracy,
          misconceptions: q.misconceptions,
          answerKey: q.answerKey,
          commonWrongAnswers: q.commonWrongAnswers,
          topErrorTypes: q.topErrorTypes,
          concepts: q.concepts,
          topics: q.topics,
        }));

        const systemPrompt = buildSystemPrompt(length, focus, promptAddendum);
        const userPayload = {
          assessment: {
            title: assessment.title,
            type: assessment.type,
            instructions: assessment.instructions,
          },
          classStats: {
            attemptCount: aggregate.attemptCount,
            avgScore: aggregate.avgScore,
            signalPct: aggregate.signalPct,
            weakConcepts: aggregate.weakConcepts,
            weakTopics: aggregate.weakTopics,
            topErrorTypes: aggregate.topErrorTypes,
          },
          hardestQuestions: hardest,
          options: { focus, length, promptAddendum: promptAddendum || null },
        };

        send("stage", { stage: "prompting", label: "Asking the model" });

        const raw = await provider.generateText({
          messages: [
            { role: "system", content: systemPrompt },
            {
              role: "user",
              content:
                "Generate the class review as strict JSON matching the schema in the system message. Inputs follow:\n\n" +
                JSON.stringify(userPayload, null, 2),
            },
          ],
          maxTokens: length === "full" ? 4000 : 2500,
          temperature: 0.4,
          json: true,
          // /ops/ai-spend attribution. User is the prof; course scopes cost.
          usageContext: {
            feature: "class-review",
            userId,
            courseId,
          },
        });

        if (!raw) {
          throw new Error(
            "AI provider returned no content. Check your AI provider API key / model settings."
          );
        }

        send("stage", { stage: "parsing", label: "Parsing output" });

        const parsed = safeParseReview(raw);
        if (!parsed.ok) {
          throw new Error(parsed.error);
        }

        await db.assessmentClassReview.update({
          where: { id: review.id },
          data: {
            status: "READY",
            content: parsed.value as unknown as object,
            updatedAt: new Date(),
          },
        });

        // Emit CLASS_REVIEW_GENERATED for /ops/usage feature-adoption counts.
        await logEvent({
          type: "CLASS_REVIEW_GENERATED",
          userId,
          courseId,
          assessmentId,
          payload: {
            reviewId: review.id,
            length,
            attemptCount: aggregate.attemptCount,
          },
        });

        send("complete", { reviewId: review.id });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Generation failed";
        try {
          await db.assessmentClassReview.update({
            where: { id: review.id },
            data: { status: "FAILED", errorMessage: message },
          });
        } catch {
          // best-effort persist of the failure state
        }
        send("error", { message, reviewId: review.id });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

// ── Prompt + parsing ───────────────────────────────────────────────────────

function buildSystemPrompt(
  length: "short" | "full",
  focus: FocusConfig,
  addendum: string
): string {
  const lengthGuidance =
    length === "short"
      ? "Target a ~10-minute recap the professor can run at the start of the next class."
      : "Target a ~30-minute full review session the professor can run as a dedicated class.";

  const focusLines: string[] = [];
  focusLines.push(
    focus.hardestQuestions
      ? "- Include `hardestQuestions` with 3–8 entries, selecting the lowest-accuracy items from the input."
      : "- Set `hardestQuestions` to an empty array."
  );
  focusLines.push(
    focus.misconceptions
      ? "- Include `misconceptions` with 2–5 entries, each calling out a specific wrong mental model and its correction."
      : "- Set `misconceptions` to an empty array."
  );
  focusLines.push(
    focus.conceptRecap
      ? "- Include `conceptRecap` with 2–5 entries covering the weakest concepts/topics in the input."
      : "- Set `conceptRecap` to an empty array."
  );
  focusLines.push(
    focus.discussionPrompts
      ? "- Include `discussionPrompts` with 3–5 open-ended in-class questions."
      : "- Set `discussionPrompts` to an empty array."
  );

  const addendumBlock = addendum
    ? `\n\nThe professor added these special instructions — honor them:\n"""\n${addendum}\n"""`
    : "";

  return [
    "You are an expert teaching assistant helping a professor turn a graded assessment into a class-wide review session. Base everything strictly on the provided inputs — do not invent facts the data does not support.",
    lengthGuidance,
    "Output STRICT JSON ONLY — no prose, no markdown fences. The JSON must match this TypeScript type exactly:",
    "",
    "type ClassReview = {",
    "  overview: string;                       // 2\u20133 sentence opening the professor can read aloud",
    "  keyTakeaways: string[];                 // 3\u20135 short bullets",
    "  hardestQuestions: Array<{",
    "    questionPrompt: string;               // verbatim from input",
    "    classAccuracy: number;                // 0..100, from input",
    "    whyHard: string;                      // brief diagnosis grounded in the wrong-answer patterns",
    "    walkthrough: string;                  // teacher-voiced worked solution",
    "    commonWrongPatterns: string[];        // concrete patterns seen in input",
    "  }>;",
    "  misconceptions: Array<{",
    "    concept: string;",
    "    whatStudentsThink: string;            // the wrong mental model",
    "    whatsActuallyTrue: string;            // the correction",
    "    exampleFix: string;                   // one concrete example",
    "  }>;",
    "  conceptRecap: Array<{ concept: string; summary: string }>;",
    "  discussionPrompts: string[];",
    "};",
    "",
    "Focus rules:",
    ...focusLines,
    "",
    "Important:",
    "- Quote `questionPrompt` verbatim from the input; never paraphrase it.",
    "- Keep walkthroughs self-contained; do not reference external materials by name unless the input does.",
    "- Prefer concrete wording over generic platitudes.",
    "- Return ONE JSON object; no wrapping arrays or keys.",
    addendumBlock,
  ].join("\n");
}

type ClassReviewShape = {
  overview: string;
  keyTakeaways: string[];
  hardestQuestions: Array<{
    questionPrompt: string;
    classAccuracy: number;
    whyHard: string;
    walkthrough: string;
    commonWrongPatterns: string[];
  }>;
  misconceptions: Array<{
    concept: string;
    whatStudentsThink: string;
    whatsActuallyTrue: string;
    exampleFix: string;
  }>;
  conceptRecap: Array<{ concept: string; summary: string }>;
  discussionPrompts: string[];
};

function safeParseReview(
  raw: string
):
  | { ok: true; value: ClassReviewShape }
  | { ok: false; error: string } {
  // Strip any stray code fences — some providers ignore json mode.
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripped);
  } catch {
    return { ok: false, error: "Model returned non-JSON output." };
  }

  if (!parsed || typeof parsed !== "object") {
    return { ok: false, error: "Model output is not a JSON object." };
  }

  const p = parsed as Partial<ClassReviewShape>;
  const ok =
    typeof p.overview === "string" &&
    Array.isArray(p.keyTakeaways) &&
    Array.isArray(p.hardestQuestions) &&
    Array.isArray(p.misconceptions) &&
    Array.isArray(p.conceptRecap) &&
    Array.isArray(p.discussionPrompts);

  if (!ok) {
    return {
      ok: false,
      error:
        "Model output missing required fields (overview, keyTakeaways, hardestQuestions, misconceptions, conceptRecap, discussionPrompts).",
    };
  }

  return { ok: true, value: parsed as ClassReviewShape };
}
