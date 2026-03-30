import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod/v4";

const startAttemptSchema = z.object({
  assessmentId: z.string(),
  attemptType: z.enum(["ORIGINAL", "RETAKE"]).default("ORIGINAL"),
  parentAttemptId: z.string().optional(),
});

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "STUDENT") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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

  const isEnrolled = assessment.course.enrollments.some(
    (e) => e.studentId === session.user.id
  );
  if (!isEnrolled) {
    return NextResponse.json({ error: "Not enrolled in this course" }, { status: 403 });
  }

  if (attemptType === "ORIGINAL") {
    const existingAttempt = await db.assessmentAttempt.findFirst({
      where: {
        assessmentId,
        studentId: session.user.id,
        attemptType: "ORIGINAL",
      },
    });
    if (existingAttempt) {
      return NextResponse.json({ attempt: existingAttempt });
    }
  }

  const attempt = await db.assessmentAttempt.create({
    data: {
      assessmentId,
      studentId: session.user.id,
      attemptType,
      parentAttemptId,
      maxPossible: assessment.totalPoints,
    },
  });

  return NextResponse.json({ attempt }, { status: 201 });
}
