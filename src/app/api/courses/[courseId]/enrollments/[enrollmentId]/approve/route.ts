import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { EnrollmentStatus } from "@/generated/prisma/enums";
import { logger } from "@/lib/logger";
import { warmPathPlanCache } from "@/lib/agents/path-planner-runner";

// ───────────────────────────────────────────────────────────────────────────
//  POST /api/courses/[courseId]/enrollments/[enrollmentId]/approve
//
//  Flip a PENDING_REVIEW enrollment to APPROVED. Idempotent — calling on
//  an already-APPROVED row returns success. Returns 409 if the row is
//  DENIED (re-approving a denied row should be an explicit professor
//  action via DB; defer the UI for that).
//
//  Auth: course professor only.
// ───────────────────────────────────────────────────────────────────────────
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; enrollmentId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { courseId, enrollmentId } = await params;

  const owns = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });
  if (!owns) return apiError("Course not found", 404);

  const enrollment = await db.enrollment.findFirst({
    where: { id: enrollmentId, courseId },
    select: { id: true, status: true, studentId: true },
  });
  if (!enrollment) return apiError("Enrollment not found", 404);

  if (enrollment.status === EnrollmentStatus.APPROVED) {
    return NextResponse.json({ approved: true, alreadyApproved: true });
  }

  if (enrollment.status === EnrollmentStatus.DENIED) {
    return apiError("Cannot approve a previously denied enrollment", 409);
  }

  await db.enrollment.update({
    where: { id: enrollmentId },
    data: { status: EnrollmentStatus.APPROVED },
  });

  warmPathPlanCache(enrollment.studentId, courseId);

  logger.info("Enrollment approved", {
    courseId,
    enrollmentId,
    studentId: enrollment.studentId,
    approvedBy: userId,
  });

  return NextResponse.json({ approved: true });
}
