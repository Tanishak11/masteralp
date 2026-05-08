import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod/v4";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
const startAttemptSchema = z.object({
  assessmentId: z.string(),
  attemptType: z.enum(["ORIGINAL", "RETAKE"]).default("ORIGINAL"),
  parentAttemptId: z.string().optional(),
});

export async function POST(req: Request) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const body = await req.json();
  const parsed = startAttemptSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const { assessmentId, attemptType, parentAttemptId } = parsed.data;

  const assessment = await db.assessment.findUnique({
    where: { id: assessmentId, status: "PUBLISHED" },
    include: { course: { include: { enrollments: true } }, policy: true },
  });

  if (!assessment) {
    return NextResponse.json({ error: "Assessment not found" }, { status: 404 });
  }

  if (assessment.closesAt && new Date() > assessment.closesAt) {
    return NextResponse.json({ error: "This assessment has closed" }, { status: 403 });
  }

  const isEnrolled = assessment.course.enrollments.some(
    (e) => e.studentId === userId
  );
  if (!isEnrolled) {
    return NextResponse.json({ error: "Not enrolled in this course" }, { status: 403 });
  }

  if (attemptType === "ORIGINAL") {
    const existingAttempt = await db.assessmentAttempt.findFirst({
      where: {
        assessmentId,
        studentId: userId,
        attemptType: "ORIGINAL",
      },
    });
    if (existingAttempt) {
      return NextResponse.json({ attempt: existingAttempt });
    }
  }

  // 2026-05 audit P1-8: parentAttemptId is client-controlled. Without
  // verification, a student could chain a RETAKE off another student's
  // attempt and inherit grading context. Require the parent to belong
  // to the same student.
  if (parentAttemptId) {
    const parent = await db.assessmentAttempt.findFirst({
      where: { id: parentAttemptId, studentId: userId },
      select: { id: true },
    });
    if (!parent) {
      return NextResponse.json(
        { error: "Parent attempt not found for this student" },
        { status: 404 },
      );
    }
  }

  const attempt = await db.assessmentAttempt.create({
    data: {
      assessmentId,
      studentId: userId,
      attemptType,
      parentAttemptId,
      maxPossible: assessment.totalPoints,
    },
  });

  return NextResponse.json({ attempt }, { status: 201 });
}
