import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ assessmentId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { assessmentId } = await params;

  const assessment = await db.assessment.findUnique({
    where: { id: assessmentId },
    select: { courseId: true },
  });
  if (!assessment) {
    return apiError("Assessment not found", 404);
  }
  const enrollment = await db.enrollment.findFirst({
    where: { courseId: assessment.courseId, studentId: userId! },
  });
  if (!enrollment) {
    return apiError("Not enrolled in this course", 403);
  }

  const questions = await db.question.findMany({
    where: { assessmentId },
    select: {
      id: true,
      type: true,
      prompt: true,
      points: true,
      options: true,
      sortOrder: true,
    },
    orderBy: { sortOrder: "asc" },
  });

  return NextResponse.json({ questions });
}
