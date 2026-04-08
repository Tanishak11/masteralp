import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import {
  requireAuth,
  isErrorResponse,
  parseBody,
  notFound,
} from "@/lib/api-utils";
import { joinCourseSchema } from "@/lib/validations";

export async function POST(req: Request) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const parsed = await parseBody(req, joinCourseSchema);
  if (parsed instanceof NextResponse) return parsed;

  const code = parsed.code.trim().toUpperCase();

  const course = await db.course.findFirst({
    where: { joinCode: code },
    select: { id: true, title: true, code: true, isActive: true },
  });

  if (!course || !course.isActive) {
    return notFound("Course not found or inactive");
  }

  const existing = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId: course.id, studentId: userId } },
  });

  if (existing) {
    return NextResponse.json(
      { error: "Already enrolled", course },
      { status: 409 }
    );
  }

  await db.enrollment.create({
    data: { courseId: course.id, studentId: userId },
  });

  return NextResponse.json({ enrolled: true, course });
}
