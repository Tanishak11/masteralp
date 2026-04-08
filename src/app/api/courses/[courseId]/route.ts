import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { NextResponse } from "next/server";

function generateJoinCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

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

  const course = await db.course.findUnique({
    where: { id: courseId },
    include: {
      professor: { select: { name: true, email: true } },
      _count: {
        select: {
          enrollments: true,
          assessments: true,
          topics: true,
          concepts: true,
        },
      },
    },
  });

  if (!course) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }

  return NextResponse.json({ course });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;

  const existing = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });

  if (!existing) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }

  const body = await req.json();
  const allowedFields = ["title", "code", "term", "description", "isActive", "joinCode"] as const;
  const data: Record<string, unknown> = {};

  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      data[field] = body[field];
    }
  }

  if (body.generateJoinCode === true) {
    data.joinCode = generateJoinCode();
  }

  const course = await db.course.update({
    where: { id: courseId },
    data,
  });

  return NextResponse.json({ course });
}
