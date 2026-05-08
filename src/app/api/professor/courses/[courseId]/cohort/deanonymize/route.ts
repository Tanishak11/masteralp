/**
 * Phase 13 — deanonymize an at-risk student.
 *
 * The Class Brain dashboard surfaces students by their `anonId`
 * (`ID-3F2A`). This endpoint accepts the underlying `realIdHash` plus a
 * professor-supplied justification, audits the action, and returns the
 * real student record.
 *
 * Auth: only the course's professor (or MASTERALP_STAFF) may
 * deanonymize. The justification is required (≥10 chars) and persisted
 * on the LearningEvent payload.
 */

import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import {
  requireAuth,
  isErrorResponse,
  apiError,
  forbidden,
  notFound,
} from "@/lib/api-utils";
import { lookupByRealIdHash } from "@/lib/services/cohort/anonymize";

export const dynamic = "force-dynamic";

const RequestSchema = z.object({
  realIdHash: z.string().min(8).max(128),
  justification: z.string().min(10).max(560),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId, session } = authResult;
  const role = session.user.role;

  const { courseId } = await params;
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, professorId: true },
  });
  if (!course) return notFound("Course not found");
  if (course.professorId !== userId && role !== "MASTERALP_STAFF") {
    return forbidden("Only the course's professor can deanonymize students");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("Invalid JSON body");
  }
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(`Invalid request: ${parsed.error.message.slice(0, 200)}`);
  }

  const enrollments = await db.enrollment.findMany({
    where: { courseId, status: "APPROVED" },
    select: { studentId: true },
  });
  const studentId = lookupByRealIdHash({
    courseId,
    realIdHash: parsed.data.realIdHash,
    cohortStudentIds: enrollments.map((e) => e.studentId),
  });
  if (!studentId) return notFound("Student not found in cohort");

  const student = await db.user.findUnique({
    where: { id: studentId },
    select: { id: true, name: true, email: true },
  });
  if (!student) return notFound("Student record missing");

  // Audit FIRST so we always have the record even if the response payload
  // is cached or screen-shared.
  await db.learningEvent.create({
    data: {
      type: "PROFESSOR_DEANONYMIZED",
      userId, // the professor, not the student — this is *their* action
      courseId,
      payload: {
        deanonymizedStudentId: student.id,
        justification: parsed.data.justification,
        realIdHash: parsed.data.realIdHash,
      } as unknown as object,
    },
  });

  return NextResponse.json({
    student: {
      id: student.id,
      name: student.name,
      email: student.email,
    },
  });
}
