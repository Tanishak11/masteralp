import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, notFound } from "@/lib/api-utils";
import { gradeOpenResponse } from "@/lib/services/ai-grading";
import { logger } from "@/lib/logger";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; assessmentId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId, assessmentId } = await params;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });
  if (!course) return notFound("Course not found");

  const ungradedResponses = await db.attemptResponse.findMany({
    where: {
      attempt: { assessmentId },
      question: { type: "LONG_ANSWER" },
      aiScore: { equals: null },
    },
    include: {
      question: {
        select: {
          prompt: true,
          rubric: true,
          baselineAnswer: true,
          points: true,
        },
      },
    },
    take: 50,
  });

  if (ungradedResponses.length === 0) {
    return NextResponse.json({ graded: 0, message: "No ungraded responses" });
  }

  let graded = 0;

  for (const response of ungradedResponses) {
    const studentAnswer =
      typeof response.answer === "object" && response.answer !== null
        ? (response.answer as { text?: string }).text || ""
        : String(response.answer ?? "");

    if (!studentAnswer.trim()) continue;

    await gradeOpenResponse({
      responseId: response.id,
      studentAnswer,
      questionPrompt: response.question.prompt,
      rubric: response.question.rubric,
      baselineAnswer: response.question.baselineAnswer,
      maxPoints: response.question.points,
    });

    graded++;
  }

  logger.info("AI batch grading completed", {
    assessmentId,
    graded,
    total: ungradedResponses.length,
  });

  return NextResponse.json({ graded, total: ungradedResponses.length });
}
