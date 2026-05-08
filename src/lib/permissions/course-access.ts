import { db } from "@/lib/db";

/**
 * Centralized course-access gate (audit 2026-05, P0-14).
 *
 * Most API routes that take a `courseId` need to verify two things:
 *   1. the course exists; and
 *   2. the calling user has a role-appropriate relationship to it
 *      (professor of, TA on, enrolled in, or a tenant admin of the
 *      same university).
 *
 * The pattern was inlined in many places, sometimes incorrectly. This
 * helper canonicalises it. Routes should call:
 *
 *   const access = await getCourseAccess(courseId, session.user);
 *   if (!access.ok) return access.response;
 *
 * The returned `access.course` carries the fields needed for downstream
 * authorisation (professorId, universityId, ...).
 */

import { NextResponse } from "next/server";

export type CourseRole =
  | "PROFESSOR" // owner of the course
  | "TEACHING_ASSISTANT" // TA on the course (also satisfies "professor-side")
  | "ENROLLED_STUDENT" // enrolled student
  | "UNIVERSITY_ADMIN" // tenant admin in the same university
  | "MASTERALP_STAFF"; // platform staff

export interface CourseAccessUser {
  id: string;
  role:
    | "PROFESSOR"
    | "TEACHING_ASSISTANT"
    | "STUDENT"
    | "UNIVERSITY_ADMIN"
    | "MASTERALP_STAFF";
  universityId: string | null;
}

export type CourseAccessResult =
  | {
      ok: true;
      role: CourseRole;
      course: {
        id: string;
        professorId: string;
        universityId: string | null;
      };
    }
  | { ok: false; response: NextResponse };

const FORBIDDEN = NextResponse.json(
  { error: "Forbidden" },
  { status: 403 },
);
const NOT_FOUND = NextResponse.json(
  { error: "Course not found" },
  { status: 404 },
);

export async function getCourseAccess(
  courseId: string,
  user: CourseAccessUser,
): Promise<CourseAccessResult> {
  // Note: the current schema has no per-course TA assignment table —
  // TEACHING_ASSISTANT is a global role. We therefore allow TAs the same
  // course access only when (a) they are the recorded professorId or
  // (b) they're in the same tenant (covered by the UNIVERSITY_ADMIN
  // branch is not appropriate; we leave TAs to the same-tenant gate
  // below by intentionally NOT giving them automatic access to every
  // course). When a per-course TA model lands, this is the place to
  // wire it.
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      professorId: true,
      universityId: true,
      enrollments: {
        where: { studentId: user.id },
        select: { id: true },
      },
    },
  });

  if (!course) {
    return { ok: false, response: NOT_FOUND };
  }

  const sameTenant =
    user.universityId !== null && user.universityId === course.universityId;

  if (user.role === "MASTERALP_STAFF") {
    return {
      ok: true,
      role: "MASTERALP_STAFF",
      course: {
        id: course.id,
        professorId: course.professorId,
        universityId: course.universityId,
      },
    };
  }

  if (user.role === "UNIVERSITY_ADMIN" && sameTenant) {
    return {
      ok: true,
      role: "UNIVERSITY_ADMIN",
      course: {
        id: course.id,
        professorId: course.professorId,
        universityId: course.universityId,
      },
    };
  }

  if (user.role === "PROFESSOR" && course.professorId === user.id) {
    return {
      ok: true,
      role: "PROFESSOR",
      course: {
        id: course.id,
        professorId: course.professorId,
        universityId: course.universityId,
      },
    };
  }

  if (
    user.role === "TEACHING_ASSISTANT" &&
    (course.professorId === user.id || sameTenant)
  ) {
    return {
      ok: true,
      role: "TEACHING_ASSISTANT",
      course: {
        id: course.id,
        professorId: course.professorId,
        universityId: course.universityId,
      },
    };
  }

  if (user.role === "STUDENT" && course.enrollments.length > 0) {
    return {
      ok: true,
      role: "ENROLLED_STUDENT",
      course: {
        id: course.id,
        professorId: course.professorId,
        universityId: course.universityId,
      },
    };
  }

  return { ok: false, response: FORBIDDEN };
}

/**
 * Convenience predicate for "is this user on the staff side of this
 * course?" — professor, TA, or tenant/platform admin.
 */
export function isStaffRole(role: CourseRole): boolean {
  return (
    role === "PROFESSOR" ||
    role === "TEACHING_ASSISTANT" ||
    role === "UNIVERSITY_ADMIN" ||
    role === "MASTERALP_STAFF"
  );
}
