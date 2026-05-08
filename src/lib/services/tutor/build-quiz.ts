import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getAIProvider } from "@/lib/ai/provider";

/**
 * Pure service for generating an ephemeral 5-question MCQ drill on a
 * concept the student picked.
 *
 * Two callers today:
 *   1. POST /api/student/tutor/[courseId]/quiz — the structured Quiz UI.
 *   2. The `create_quiz` tool, dispatched by the master tutor chat when
 *      the student says "quiz me on X".
 */

export type QuizQuestion = {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
};

export type QuizPayload = {
  conceptId: string;
  conceptName: string;
  questions: QuizQuestion[];
};

export type BuildQuizResult =
  | { ok: true; payload: QuizPayload }
  | { ok: false; reason: "concept_not_found" | "generation_failed" };

export async function buildQuiz(opts: {
  studentId: string;
  courseId: string;
  conceptId: string;
  count?: number;
}): Promise<BuildQuizResult> {
  const concept = await db.concept.findUnique({
    where: { id: opts.conceptId },
    select: { id: true, name: true, courseId: true },
  });
  if (!concept || concept.courseId !== opts.courseId) {
    return { ok: false, reason: "concept_not_found" };
  }

  let raw: Awaited<ReturnType<ReturnType<typeof getAIProvider>["generatePracticeQuestions"]>>;
  try {
    raw = await getAIProvider().generatePracticeQuestions({
      conceptName: concept.name,
      difficulty: "MEDIUM",
      count: opts.count ?? 5,
    });
  } catch (err) {
    logger.error("buildQuiz: generation failed", {
      courseId: opts.courseId,
      conceptId: concept.id,
      error: err instanceof Error ? err.message : String(err),
    });
    return { ok: false, reason: "generation_failed" };
  }

  const questions = raw
    .map((q, idx): QuizQuestion => {
      const correctIndex = (q.answerKey as { correctIndex?: number } | undefined)
        ?.correctIndex;
      return {
        id: `q_${concept.id}_${idx}`,
        prompt: q.prompt,
        options: q.options ?? [],
        correctIndex: typeof correctIndex === "number" ? correctIndex : 0,
      };
    })
    .filter((q) => q.options.length >= 2);

  if (questions.length === 0) {
    return { ok: false, reason: "generation_failed" };
  }

  return {
    ok: true,
    payload: {
      conceptId: concept.id,
      conceptName: concept.name,
      questions,
    },
  };
}
