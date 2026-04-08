import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, notFound } from "@/lib/api-utils";
import { computeRiskScore } from "@/lib/services/risk-scoring";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });
  if (!course) return notFound("Course not found");

  const enrollments = await db.enrollment.findMany({
    where: { courseId },
    select: {
      student: { select: { id: true, name: true, email: true } },
    },
  });

  const riskScores = await Promise.all(
    enrollments.map(async (e) => {
      const risk = await computeRiskScore(e.student.id, courseId);
      return {
        ...risk,
        studentName: e.student.name,
        studentEmail: e.student.email,
      };
    })
  );

  riskScores.sort((a, b) => b.score - a.score);

  return NextResponse.json({
    courseId,
    students: riskScores,
    summary: {
      total: riskScores.length,
      critical: riskScores.filter((r) => r.level === "critical").length,
      high: riskScores.filter((r) => r.level === "high").length,
      medium: riskScores.filter((r) => r.level === "medium").length,
      low: riskScores.filter((r) => r.level === "low").length,
    },
  });
}
