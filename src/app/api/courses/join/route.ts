import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import {
  requireAuth,
  isErrorResponse,
  parseBody,
  notFound,
} from "@/lib/api-utils";
import { joinCourseSchema } from "@/lib/validations";
import { EnrollmentStatus } from "@/generated/prisma/enums";
import { logger } from "@/lib/logger";
import { warmPathPlanCache } from "@/lib/agents/path-planner-runner";

// ───────────────────────────────────────────────────────────────────────────
//  POST /api/courses/join
//
//  Body:
//    { code, studentId?, requestReview? }
//
//  Behavior:
//    1. Look up course by joinCode.
//    2. If course has zero roster entries → wide-open join, create
//       APPROVED enrollment. Same as the legacy behavior.
//    3. If course is gated (≥1 roster entry):
//       - studentId missing → 400 STUDENT_ID_REQUIRED so the client can
//         reveal the studentId field.
//       - studentId on roster → save it onto User, create APPROVED row.
//       - studentId not on roster, !requestReview → 400 ID_NOT_ON_ROSTER
//         so the client can show "double check your student ID" + the
//         "My ID is correct — request manual review" button.
//       - studentId not on roster, requestReview === true → save it onto
//         User, upsert enrollment with status PENDING_REVIEW.
// ───────────────────────────────────────────────────────────────────────────

export async function POST(req: Request) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const parsed = await parseBody(req, joinCourseSchema);
  if (parsed instanceof NextResponse) return parsed;

  const code = parsed.code.trim().toUpperCase();
  const rawStudentId = parsed.studentId?.trim().toUpperCase();
  const requestReview = parsed.requestReview === true;

  const course = await db.course.findFirst({
    where: { joinCode: code },
    select: { id: true, title: true, code: true, isActive: true },
  });

  if (!course || !course.isActive) {
    return notFound("Course not found or inactive");
  }

  // Already-enrolled check first — short-circuits both gated and ungated
  // paths. We surface the existing status so the client can render the
  // right copy ("you're enrolled" vs "your request is pending review" vs
  // "your previous request was denied").
  const existing = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId: course.id, studentId: userId } },
    select: { status: true },
  });
  if (existing) {
    return NextResponse.json(
      { error: "ALREADY_ENROLLED", course, status: existing.status },
      { status: 409 },
    );
  }

  // Gating decision: a course is gated iff at least one roster entry exists.
  const rosterCount = await db.courseRosterEntry.count({
    where: { courseId: course.id },
  });

  // Ungated path — preserve legacy behavior exactly.
  if (rosterCount === 0) {
    await db.enrollment.create({
      data: {
        courseId: course.id,
        studentId: userId,
        status: EnrollmentStatus.APPROVED,
      },
    });
    warmPathPlanCache(userId, course.id);
    return NextResponse.json({
      enrolled: true,
      status: EnrollmentStatus.APPROVED,
      course,
    });
  }

  // Gated path — student ID required.
  if (!rawStudentId) {
    return NextResponse.json(
      { error: "STUDENT_ID_REQUIRED", course, isGated: true },
      { status: 400 },
    );
  }

  const onRoster = await db.courseRosterEntry.findUnique({
    where: {
      courseId_studentId: { courseId: course.id, studentId: rawStudentId },
    },
    select: { id: true },
  });

  if (onRoster) {
    // Match — auto-enroll and persist studentId on the User for next time.
    await db.$transaction([
      db.user.update({
        where: { id: userId },
        data: { studentId: rawStudentId },
      }),
      db.enrollment.create({
        data: {
          courseId: course.id,
          studentId: userId,
          status: EnrollmentStatus.APPROVED,
        },
      }),
    ]);
    warmPathPlanCache(userId, course.id);
    return NextResponse.json({
      enrolled: true,
      status: EnrollmentStatus.APPROVED,
      course,
    });
  }

  // No roster match.
  if (!requestReview) {
    return NextResponse.json(
      { error: "ID_NOT_ON_ROSTER", course, isGated: true },
      { status: 400 },
    );
  }

  // Student confirmed their ID is correct → create a PENDING_REVIEW row.
  await db.$transaction([
    db.user.update({
      where: { id: userId },
      data: { studentId: rawStudentId },
    }),
    db.enrollment.create({
      data: {
        courseId: course.id,
        studentId: userId,
        status: EnrollmentStatus.PENDING_REVIEW,
      },
    }),
  ]);

  logger.info("Pending enrollment review created", {
    courseId: course.id,
    studentId: userId,
    typedStudentId: rawStudentId,
  });

  return NextResponse.json({
    enrolled: false,
    status: EnrollmentStatus.PENDING_REVIEW,
    course,
  });
}
