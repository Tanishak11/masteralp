import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getAIProvider } from "@/lib/ai/provider";

/**
 * POST /api/student/tutor/[courseId]/quiz
 *
 * Tutor-tab Quiz mode generator. Returns 5 ephemeral multiple-choice
 * questions for a concept the student picks. Not persisted as
 * SessionQuestion rows — the Quiz mode is a quick-feedback drill,
 * separate from the session journey.
 *
 * Body: { conceptId: string }
 * Returns: { questions: [{ id, prompt, options, correctIndex }] }
 */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ courseId: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { courseId } = await ctx.params;
  const body = (await request.json().catch(() => null)) as
    | { conceptId?: string }
    | null;
  if (!body?.conceptId) {
    return NextResponse.json(
      { error: "conceptId is required" },
      { status: 400 },
    );
  }

  const enrollment = await db.enrollment.findUnique({
    where: {
      courseId_studentId: { courseId, studentId: session.user.id },
    },
    select: { courseId: true },
  });
  if (!enrollment) {
    return NextResponse.json({ error: "Not enrolled" }, { status: 403 });
  }

  const concept = await db.concept.findUnique({
    where: { id: body.conceptId },
    select: { id: true, name: true, courseId: true },
  });
  if (!concept || concept.courseId !== courseId) {
    return NextResponse.json(
      { error: "Concept not found in course" },
      { status: 404 },
    );
  }

  let raw: Awaited<ReturnType<ReturnType<typeof getAIProvider>["generatePracticeQuestions"]>>;
  try {
    raw = await getAIProvider().generatePracticeQuestions({
      conceptName: concept.name,
      difficulty: "MEDIUM",
      count: 5,
    });
  } catch (err) {
    logger.error("/tutor/quiz: generation failed", {
      courseId,
      conceptId: concept.id,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Generation failed; try again." },
      { status: 502 },
    );
  }

  const questions = raw
    .map((q, idx) => {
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
    return NextResponse.json(
      { error: "No questions generated; try again." },
      { status: 502 },
    );
  }

  return NextResponse.json({
    conceptId: concept.id,
    conceptName: concept.name,
    questions,
  });
}
