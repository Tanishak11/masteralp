import { db } from "@/lib/db";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET() {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const enrollments = await db.enrollment.findMany({
    where: { studentId: userId },
    include: {
      course: {
        select: {
          id: true,
          title: true,
          code: true,
          professor: { select: { name: true } },
        },
      },
    },
  });

  const courses = enrollments.map((e) => ({
    id: e.course.id,
    title: e.course.title,
    code: e.course.code,
    professor: e.course.professor,
  }));

  return NextResponse.json(courses);
}
