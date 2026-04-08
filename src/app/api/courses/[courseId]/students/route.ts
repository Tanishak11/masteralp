import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { z } from "zod/v4";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;

  const isOwner = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });
  if (!isOwner) {
    const enrollment = await db.enrollment.findFirst({
      where: { courseId, studentId: userId! },
    });
    if (!enrollment) {
      return apiError("Course not found", 404);
    }
  }

  const enrollments = await db.enrollment.findMany({
    where: { courseId },
    include: {
      student: {
        select: { id: true, name: true, email: true },
      },
    },
    orderBy: { enrolledAt: "desc" },
  });

  return NextResponse.json({ enrollments });
}

const enrollSchema = z.object({
  email: z.email(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
  });
  if (!course) {
    return apiError("Course not found", 404);
  }

  const body = await req.json();
  const parsed = enrollSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid email" }, { status: 400 });
  }

  const student = await db.user.findUnique({
    where: { email: parsed.data.email },
  });

  if (!student || student.role !== "STUDENT") {
    return NextResponse.json(
      { error: "Student not found. They must register first." },
      { status: 404 }
    );
  }

  const existing = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: student.id } },
  });

  if (existing) {
    return NextResponse.json(
      { error: "Student is already enrolled" },
      { status: 409 }
    );
  }

  const enrollment = await db.enrollment.create({
    data: { courseId, studentId: student.id },
    include: { student: { select: { id: true, name: true, email: true } } },
  });

  return NextResponse.json({ enrollment }, { status: 201 });
}
