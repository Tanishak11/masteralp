import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { APPROVED_ONLY } from "@/lib/enrollment-filters";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ assessmentId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { assessmentId } = await params;

  const assessmentRecord = await db.assessment.findUnique({
    where: { id: assessmentId },
    select: { courseId: true },
  });
  if (!assessmentRecord) {
    return apiError("Assessment not found", 404);
  }
  // Filter to APPROVED — students with PENDING_REVIEW or DENIED enrollments
  // must NOT be able to load exam content.
  const enrollment = await db.enrollment.findFirst({
    where: {
      courseId: assessmentRecord.courseId,
      studentId: userId!,
      ...APPROVED_ONLY,
    },
  });
  if (!enrollment) {
    return apiError("Not enrolled in this course", 403);
  }

  const assessment = await db.assessment.findUnique({
    where: { id: assessmentId, status: "PUBLISHED" },
    include: {
      course: { select: { title: true, code: true } },
      policy: {
        select: {
          retakesEnabled: true,
          remediationRequired: true,
          retakeEligibilityThreshold: true,
        },
      },
      _count: { select: { questions: true } },
    },
  });

  if (!assessment) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const attempts = await db.assessmentAttempt.findMany({
    where: {
      assessmentId,
      studentId: userId,
    },
    select: {
      id: true,
      status: true,
      percentage: true,
      totalScore: true,
      maxPossible: true,
      submittedAt: true,
      attemptType: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ assessment, attempts });
}
