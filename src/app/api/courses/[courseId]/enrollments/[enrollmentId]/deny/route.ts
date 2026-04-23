import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { EnrollmentStatus } from "@/generated/prisma/enums";
import { logger } from "@/lib/logger";

// ───────────────────────────────────────────────────────────────────────────
//  POST /api/courses/[courseId]/enrollments/[enrollmentId]/deny
//
//  Flip a PENDING_REVIEW enrollment to DENIED. The row stays in the DB so
//  the unique (courseId, studentId) slot is occupied — prevents the same
//  student from spamming new requests with the same studentId.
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

  if (enrollment.status === EnrollmentStatus.DENIED) {
    return NextResponse.json({ denied: true, alreadyDenied: true });
  }

  await db.enrollment.update({
    where: { id: enrollmentId },
    data: { status: EnrollmentStatus.DENIED },
  });

  logger.info("Enrollment denied", {
    courseId,
    enrollmentId,
    studentId: enrollment.studentId,
    deniedBy: userId,
  });

  return NextResponse.json({ denied: true });
}
