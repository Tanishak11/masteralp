import { NextResponse } from "next/server";
import { db } from "@/lib/db";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET() {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const enrollments = await db.enrollment.findMany({
    where: { studentId: userId },
    select: { courseId: true, course: { select: { professorId: true } } },
  });

  if (enrollments.length === 0) return NextResponse.json([]);

  const courseIds = enrollments.map((e) => e.courseId);
  const professorIds = [...new Set(enrollments.map((e) => e.course.professorId))];

  const materials = await db.material.findMany({
    where: {
      userId: { in: professorIds },
      courseId: { in: courseIds },
      processingStatus: "READY",
    },
    include: {
      user: { select: { name: true, role: true } },
      folder: { select: { id: true, name: true, color: true } },
      _count: { select: { chunks: true, generatedContents: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(materials);
}
