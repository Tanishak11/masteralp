import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getAIProvider, getActiveConfig } from "@/lib/ai/provider";
import { retrieveChunks, buildSourceContext } from "@/lib/services/retrieval";

// Diagnostic payload is included in tutor responses only when this is set,
// so we can inspect prod-only failures without leaking provider errors to
// regular students.
function diagnosticEnabled(): boolean {
  return process.env.TUTOR_DIAGNOSTIC === "1" || process.env.NODE_ENV !== "production";
}

// ── Concept-aware AI tutor ──────────────────────────────────────────────
//
// Retrieval-augmented chat grounded in the course's uploaded materials.
// Two scopes:
//   • Course-wide: `conceptId` is null; retrieval runs across all
//     materials using the student's question as the query.
//   • Concept-scoped: `conceptId` is set; retrieval boosts chunks that
//     overlap the concept name, and the system prompt frames the concept.
//
// History is a short client-side trail (in-memory, ephemeral per session).
// We never persist chat state in v1 — keep the schema lean. If users
// later say "I want my chat history saved," add a TutorMessage table.

export interface TutorTurn {
  role: "user" | "assistant";
  content: string;
}

export interface TutorAskOptions {
  studentId: string;
  courseId: string;
  conceptId?: string | null;
  question: string;
  history?: TutorTurn[]; // excludes the current question
}

export interface TutorCitation {
  /** Topic or concept the snippet relates to. Shown as the citation header
   *  to students. Falls back to "Course Material" when retrieval didn't
   *  surface a specific topic match. */
  topic: string;
  /** Short text excerpt from the grounding chunk — shown when the student
   *  expands the citation. */
  snippet: string;
}

export interface TutorAnswer {
  answer: string;
  citations: TutorCitation[];
  suggestedTopic: string | null; // inferred topic for "Try a practice question"
  /** Diagnostic payload exposed only when TUTOR_DIAGNOSTIC=1 or in non-prod.
   *  Lets the operator see WHY a fallback fired (provider error reason +
   *  message) without redeploying. Never include in normal student UI. */
  _debug?: {
    providerError?: { reason: string; message: string; attempts: number };
    sourceContextChars: number;
    citationCount: number;
    model: string | null;
  };
}

export async function askTutor(opts: TutorAskOptions): Promise<TutorAnswer> {
  // Verify student is enrolled in the course — otherwise we shouldn't
  // retrieve private material chunks for them. Pull the course title
  // here too so we can ground the LLM in the actual subject matter
  // even when retrieval returns nothing — prevents the "cybersecurity
  // hackathon" hallucination we saw on courses with no parsed
  // materials yet.
  const enrollment = await db.enrollment.findFirst({
    where: { studentId: opts.studentId, courseId: opts.courseId },
    select: { id: true, course: { select: { title: true, code: true } } },
  });
  if (!enrollment) {
    return {
      answer:
        "You're not enrolled in this course — ask your professor for the join code, then come back.",
      citations: [],
      suggestedTopic: null,
    };
  }
  const courseLabel = enrollment.course.code
    ? `${enrollment.course.code} — ${enrollment.course.title}`
    : enrollment.course.title;

  // Short-circuit greetings / acknowledgements: retrieval + LLM would
  // pull irrelevant course chunks and dump them at the student. Friendly
  // greet back and nudge toward a real question. No AI call, no sources.
  const trivial = classifyTrivial(opts.question);
  if (trivial) {
    return { answer: trivial, citations: [], suggestedTopic: null };
  }

  // If a concept is scoped, include its name in the retrieval query so
  // we bias the chunks toward that topic.
  let conceptName: string | null = null;
  if (opts.conceptId) {
    const c = await db.concept.findUnique({
      where: { id: opts.conceptId },
      select: { name: true, courseId: true },
    });
    // Respect the scope contract: if the concept isn't in this course we
    // silently drop the scope (bad input, but don't error out on students).
    if (c && c.courseId === opts.courseId) {
      conceptName = c.name;
    }
  }

  // Exclude materials the professor has opted out of student-side AI use.
  // Defense in depth: `retrieveChunks` below re-applies the same filter via
  // `audience: "student"`, but filtering here keeps the downstream material
  // list honest for any future caller that reads it directly.
  const materials = await db.material.findMany({
    where: {
      courseId: opts.courseId,
      processingStatus: "READY",
      studentUse: true,
    },
    select: { id: true, userId: true },
    take: 30,
  });

  // No materials at all — refuse to call the LLM. Without any course
  // grounding the model improvises plausible-sounding off-topic prose
  // (e.g. "cybersecurity hackathon" on a course that's about something
  // else). Better to be honest than to hallucinate confidently.
  if (materials.length === 0) {
    return {
      answer:
        `Your professor hasn't uploaded materials for ${courseLabel} yet, so I don't have anything to ground my answers in. Once they upload a syllabus or lecture, I'll be able to help with concept-specific questions here.`,
      citations: [],
      suggestedTopic: conceptName,
    };
  }

  const query = conceptName ? `${conceptName}: ${opts.question}` : opts.question;

  let sourceContext = "";
  const citations: TutorCitation[] = [];
  if (materials.length > 0) {
    const chunks = await retrieveChunks({
      materialIds: materials.map((m) => m.id),
      query,
      conceptHints: conceptName ? [conceptName] : [],
      topK: 6,
      userId: opts.studentId,
      allowedUserIds: materials.map((m) => m.userId),
      audience: "student",
    });
    sourceContext = buildSourceContext(chunks, 3500);
    for (const c of chunks.slice(0, 4)) {
      // Topic label priority: concept the student is scoped to → topic/
      // concept that matched during retrieval → generic fallback. We
      // deliberately do NOT return materialId/materialTitle to the client
      // so the student UI cannot deep-link to the material detail page.
      const topic = conceptName ?? c.matchedTopic ?? "Course Material";
      citations.push({
        topic,
        snippet: c.text.slice(0, 240),
      });
    }
  }

  const system = `You are MasterAlp's tutor — a patient, precise teacher helping a university student understand course material.

COURSE: ${courseLabel}

GROUND RULES:
1. Stay strictly within the subject matter of "${courseLabel}". If the student asks about something unrelated (e.g. a different field), redirect them back to this course's actual topics in one sentence — do NOT pretend to know their other interests, hackathons, side projects, or career plans.
2. If the student is greeting, chatting, or asking what you can do, respond naturally in ≤ 2 sentences and invite them to ask a real question. Do NOT dump course content at them.
3. If they ask a real question AND source materials are provided below, your answer MUST come from those materials. Cite concepts that appear there by name.
4. If the materials don't cover the question, say so briefly ("The course materials don't cover this directly — here's a careful general answer:") and still try to help, but stay within the course's subject area.
5. Never fabricate formulas, definitions, citations, or facts about the student. Never invent context like "your hackathon focus" or "your interest in X" — if it isn't in the source materials or the student's own message, you don't know it.
6. Be direct and structured. Start with the core answer in one sentence, then expand.
7. ≤ 180 words unless the student asks for more.
8. Prefer concrete examples. Math and code should be clearly formatted.${
    conceptName
      ? `\n\nThe student's current focus concept is: "${conceptName}". Frame explanations around it.`
      : ""
  }`;

  const messages = [
    { role: "system" as const, content: system },
    ...(opts.history ?? []).slice(-6).map((t) => ({
      role: t.role,
      content: t.content,
    })),
    {
      role: "user" as const,
      content: sourceContext
        ? `SOURCE MATERIALS:\n${sourceContext}\n\nSTUDENT QUESTION:\n${opts.question}`
        : opts.question,
    },
  ];

  let answer: string;
  let providerError: { reason: string; message: string; attempts: number } | undefined;
  try {
    const raw = await getAIProvider().generateText({
      messages,
      maxTokens: 600,
      temperature: 0.3,
      onError: (info) => { providerError = info; },
    });
    if (raw && raw.trim()) {
      answer = raw.trim();
    } else {
      // Either generateText returned null (provider error captured above) or
      // the model returned whitespace. Log enough context to debug from
      // Cloud Run logs without needing the diagnostic env flag flipped.
      logger.error("Tutor LLM returned empty answer; falling back", {
        courseId: opts.courseId,
        studentId: opts.studentId,
        conceptId: opts.conceptId ?? null,
        sourceContextChars: sourceContext.length,
        citationCount: citations.length,
        providerError: providerError ?? null,
      });
      answer = fallbackAnswer(opts.question, conceptName, sourceContext);
    }
  } catch (err) {
    logger.error("Tutor generation failed", {
      error: err instanceof Error ? err.message : String(err),
      courseId: opts.courseId,
    });
    providerError = {
      reason: "thrown_exception",
      message: err instanceof Error ? err.message : String(err),
      attempts: 0,
    };
    answer = fallbackAnswer(opts.question, conceptName, sourceContext);
  }

  const result: TutorAnswer = {
    answer,
    citations,
    suggestedTopic: conceptName,
  };
  if (diagnosticEnabled()) {
    result._debug = {
      providerError,
      sourceContextChars: sourceContext.length,
      citationCount: citations.length,
      model: getActiveConfig()?.model ?? null,
    };
  }
  return result;
}

function fallbackAnswer(
  question: string,
  conceptName: string | null,
  sourceContext: string,
): string {
  if (!sourceContext && !conceptName) {
    return `I don't have course materials to ground an answer in yet. Ask your professor to upload lecture notes or slides, and I'll pull from those when I explain "${question.slice(0, 80)}".`;
  }
  return `I couldn't compose a complete answer just now. Try rephrasing, or pick a specific concept on the graph to narrow the context.`;
}

// ── Trivial-message detection ──────────────────────────────────────────
//
// Greetings / acknowledgements / capability probes shouldn't trigger RAG
// and an LLM call. If we let them through, retrieval returns the top-scored
// chunks for "hello" (which is whatever is indexed — often unrelated) and
// the model dutifully "answers" from them. That's how a student says "hi"
// and gets a wall of text about MIPS loaders.
//
// This heuristic is intentionally conservative: it ONLY matches obvious
// small talk. Any borderline message ("what?", "can you help me") falls
// through to the real tutor pipeline.

const GREETING_PATTERNS = [
  /^(hi|hey|hello|hola|yo|sup|howdy|heya)[\s!.?,]*$/i,
  /^(good\s+(morning|afternoon|evening|day))[\s!.?,]*$/i,
  /^(thanks|thank you|thx|ty|cool|nice|great|ok|okay|got it|gotcha)[\s!.?,]*$/i,
  /^(what('s| is) up|wassup)[\s!.?,]*$/i,
];

const CAPABILITY_PATTERNS = [
  /^(what can you do|who are you|help)[\s!.?,]*$/i,
  /^(how (do|does) (this|you) work)[\s!.?,]*$/i,
];

function classifyTrivial(question: string): string | null {
  const q = question.trim();
  if (q.length === 0) {
    return "What can I help you with? Ask about a concept, a formula, or a question from your course.";
  }
  if (GREETING_PATTERNS.some((r) => r.test(q))) {
    return "Hey! What can I help you with? Ask me to explain a concept, work through a problem, or quiz you — or click a concept on the map and I'll scope my answers to it.";
  }
  if (CAPABILITY_PATTERNS.some((r) => r.test(q))) {
    return "I can explain concepts from your course, walk through worked examples, or quiz you. I ground my answers in your professor's materials when I can. Try asking about a specific topic or click a concept on the map to focus the conversation.";
  }
  return null;
}
