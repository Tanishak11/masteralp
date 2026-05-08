import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { buildQuiz } from "@/lib/services/tutor/build-quiz";

/**
 * POST /api/student/tutor/[courseId]/quiz
 *
 * Tutor-tab Quiz mode generator. Returns 5 ephemeral multiple-choice
 * questions for a concept the student picks. Not persisted as
 * SessionQuestion rows — the Quiz mode is a quick-feedback drill,
 * separate from the session journey.
 *
 * The synthesis lives in `buildQuiz()` so the master tutor's `create_quiz`
 * tool can reuse it without an HTTP hop.
 *
 * Body: { conceptId: string }
 * Returns: { conceptId, conceptName, questions: [{ id, prompt, options, correctIndex }] }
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

  const result = await buildQuiz({
    studentId: session.user.id,
    courseId,
    conceptId: body.conceptId,
  });

  if (!result.ok) {
    if (result.reason === "concept_not_found") {
      return NextResponse.json(
        { error: "Concept not found in course" },
        { status: 404 },
      );
    }
    if (result.reason === "generation_failed") {
      return NextResponse.json(
        { error: "Generation failed; try again." },
        { status: 502 },
      );
    }
  }

  return NextResponse.json(result.ok ? result.payload : null);
}
