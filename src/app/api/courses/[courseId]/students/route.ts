import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { z } from "zod/v4";
import { EnrollmentStatus } from "@/generated/prisma/enums";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;

  // Optional ?status= filter. Defaults to APPROVED to preserve historical
  // behavior — every existing caller (gradebook, analytics, dashboard, etc.)
  // expects only confirmed students. Pass status=PENDING_REVIEW to fetch
  // the new "awaiting professor review" panel; status=ALL for everything.
  const statusParam = new URL(req.url).searchParams.get("status");
  const statusFilter: { status?: EnrollmentStatus } =
    statusParam === "ALL"
      ? {}
      : statusParam === "PENDING_REVIEW"
        ? { status: EnrollmentStatus.PENDING_REVIEW }
        : statusParam === "DENIED"
          ? { status: EnrollmentStatus.DENIED }
          : { status: EnrollmentStatus.APPROVED };

  const isOwner = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });
  if (!isOwner) {
    const enrollment = await db.enrollment.findFirst({
      where: { courseId, studentId: userId!, status: EnrollmentStatus.APPROVED },
    });
    if (!enrollment) {
      return apiError("Course not found", 404);
    }
  }

  const enrollments = await db.enrollment.findMany({
    where: { courseId, ...statusFilter },
    include: {
      student: {
        select: { id: true, name: true, email: true, studentId: true },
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
