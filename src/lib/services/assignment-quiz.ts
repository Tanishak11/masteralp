import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getAIProvider } from "@/lib/ai/provider";
import { AssignmentError } from "@/lib/services/assignments";

// ── Generated quiz: 3 AI-generated MCQs + 2 fixed open-ended questions ──
//
// The hackathon flow is intentionally simpler than the main
// assessment-generation pipeline (no IRT, no critique, no validation,
// no V2 batch retries). We pull text from the submission's processed
// material(s), ask the model for 3 multiple-choice questions, and append
// the two fixed reflection questions.

const FIXED_OPEN_ENDED_QUESTIONS = [
  {
    prompt:
      "What did you learn today from this presentation about: (a) Cybersecurity (b) Using AI to learn?",
    points: 5,
  },
  {
    prompt:
      "What is one practical, real-world application of this project or concept?",
    points: 5,
  },
] as const;

const MAX_SOURCE_CHARS = 12_000;

interface GeneratedMCQ {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
}

async function pullSourceText(materialIds: string[]): Promise<string> {
  if (materialIds.length === 0) return "";
  const chunks = await db.materialChunk.findMany({
    where: { materialId: { in: materialIds } },
    orderBy: [{ materialId: "asc" }, { chunkIndex: "asc" }],
    select: { text: true },
    take: 60,
  });
  let out = "";
  for (const c of chunks) {
    if (out.length + c.text.length + 2 > MAX_SOURCE_CHARS) break;
    out += c.text + "\n\n";
  }
  return out.trim();
}

async function generateMCQs(
  sourceText: string,
  contextLabel: string
): Promise<GeneratedMCQ[]> {
  const provider = getAIProvider();
  const system = `You are generating quiz questions for a class to take after watching a student team's presentation.
Your job: write exactly 3 multiple-choice questions grounded in the source content.

Rules:
- Each question must have exactly 4 options.
- One option is correct (correctIndex 0-3).
- No "all of the above" / "none of the above".
- Questions should test understanding, not trivia or wording memorization.
- Keep prompts concise (under 220 characters).

Return ONLY valid JSON in this exact shape, no markdown, no preamble:
{
  "questions": [
    {
      "prompt": "...",
      "options": ["...", "...", "...", "..."],
      "correctIndex": 0,
      "explanation": "..."
    }
  ]
}`;

  const user = `Source label: ${contextLabel}

Source content:
${sourceText.slice(0, MAX_SOURCE_CHARS)}

Generate exactly 3 multiple-choice questions.`;

  const raw = await provider.generateText({
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    maxTokens: 1500,
    temperature: 0.4,
    json: true,
    usageContext: { feature: "assignment-quiz-generation" },
  });
  if (!raw) throw new AssignmentError("AI provider unavailable", 503);

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Some providers wrap JSON in code fences or include preamble. Strip.
    const fenced = raw.match(/```(?:json)?\s*([\s\S]+?)\s*```/);
    if (fenced) {
      try {
        parsed = JSON.parse(fenced[1]);
      } catch {
        throw new AssignmentError("AI returned invalid JSON", 502);
      }
    } else {
      throw new AssignmentError("AI returned invalid JSON", 502);
    }
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    !Array.isArray((parsed as { questions?: unknown[] }).questions)
  ) {
    throw new AssignmentError("AI returned malformed quiz", 502);
  }
  const questions = (parsed as { questions: unknown[] }).questions
    .map((q): GeneratedMCQ | null => {
      if (
        !q ||
        typeof q !== "object" ||
        typeof (q as { prompt?: unknown }).prompt !== "string" ||
        !Array.isArray((q as { options?: unknown }).options) ||
        (q as { options: unknown[] }).options.length !== 4 ||
        typeof (q as { correctIndex?: unknown }).correctIndex !== "number"
      ) {
        return null;
      }
      const t = q as {
        prompt: string;
        options: unknown[];
        correctIndex: number;
        explanation?: unknown;
      };
      const options = t.options.map((o) => (typeof o === "string" ? o : ""));
      if (options.some((o) => !o)) return null;
      const correctIndex = Math.max(0, Math.min(3, Math.round(t.correctIndex)));
      return {
        prompt: t.prompt,
        options,
        correctIndex,
        explanation:
          typeof t.explanation === "string" ? t.explanation : undefined,
      };
    })
    .filter((q): q is GeneratedMCQ => q !== null);
  if (questions.length < 3) {
    throw new AssignmentError(
      `AI returned only ${questions.length} valid questions`,
      502
    );
  }
  return questions.slice(0, 3);
}

export async function generateQuizFromSubmission(
  submissionId: string,
  professorId: string
) {
  const submission = await db.assignmentSubmission.findUnique({
    where: { id: submissionId },
    include: {
      assignment: {
        select: {
          id: true,
          title: true,
          courseId: true,
          course: { select: { professorId: true } },
        },
      },
      group: { select: { id: true, name: true } },
      submitter: { select: { id: true, name: true } },
      files: {
        include: {
          material: {
            select: { id: true, title: true, processingStatus: true },
          },
        },
      },
    },
  });
  if (!submission) throw new AssignmentError("Submission not found", 404);
  if (submission.assignment.course.professorId !== professorId) {
    throw new AssignmentError("Forbidden", 403);
  }
  if (submission.files.length === 0) {
    throw new AssignmentError("Submission has no files", 400);
  }
  const allReady = submission.files.every(
    (f) => f.material.processingStatus === "READY"
  );
  if (!allReady) {
    throw new AssignmentError(
      "Submitted file is still processing — try again in a moment",
      409
    );
  }

  const materialIds = submission.files.map((f) => f.materialId);
  const sourceText = await pullSourceText(materialIds);
  if (sourceText.trim().length < 200) {
    throw new AssignmentError(
      "Submitted file did not produce enough extractable content for quiz generation",
      400
    );
  }

  const sourceLabel =
    submission.group?.name ?? submission.submitter.name ?? "Submission";
  const mcqs = await generateMCQs(sourceText, sourceLabel);

  const title = `Presentation Quiz — ${sourceLabel}`;

  // Build the Assessment row + 5 questions in a single transaction so
  // partial state never leaks if the DB hiccups mid-write.
  const assessment = await db.$transaction(async (tx) => {
    const created = await tx.assessment.create({
      data: {
        courseId: submission.assignment.courseId,
        title,
        type: "QUIZ",
        status: "DRAFT",
        instructions:
          "Auto-generated from a team presentation. Review the questions before publishing.",
        assignmentSubmissionId: submission.id,
      },
    });

    let sortOrder = 0;
    for (const mcq of mcqs) {
      await tx.question.create({
        data: {
          assessmentId: created.id,
          type: "MULTIPLE_CHOICE",
          prompt: mcq.prompt,
          points: 1,
          difficulty: "MEDIUM",
          options: mcq.options,
          answerKey: mcq.correctIndex,
          explanation: mcq.explanation ?? null,
          sortOrder: sortOrder++,
          // Track provenance: first material in submission as the proximate source.
          sourceMaterialId: materialIds[0],
        },
      });
    }

    for (const oeq of FIXED_OPEN_ENDED_QUESTIONS) {
      await tx.question.create({
        data: {
          assessmentId: created.id,
          type: "LONG_ANSWER",
          prompt: oeq.prompt,
          points: oeq.points,
          difficulty: "MEDIUM",
          sortOrder: sortOrder++,
          sourceMaterialId: materialIds[0],
        },
      });
    }

    // Update totalPoints to keep the existing UI/grade summaries honest.
    await tx.assessment.update({
      where: { id: created.id },
      data: {
        totalPoints:
          mcqs.length +
          FIXED_OPEN_ENDED_QUESTIONS.reduce((s, q) => s + q.points, 0),
      },
    });

    return created;
  });

  logger.info("Generated assignment quiz", {
    submissionId,
    assessmentId: assessment.id,
    mcqCount: mcqs.length,
  });

  return { assessmentId: assessment.id, title };
}
