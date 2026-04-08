import { db } from "@/lib/db";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; assessmentId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId, assessmentId } = await params;

  const assessment = await db.assessment.findFirst({
    where: {
      id: assessmentId,
      courseId,
      course: { professorId: userId },
    },
    select: { id: true },
  });

  if (!assessment) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const attempts = await db.assessmentAttempt.findMany({
    where: {
      assessmentId,
      status: "GRADED",
    },
    select: {
      studentId: true,
      percentage: true,
    },
  });

  if (attempts.length === 0) {
    return NextResponse.json({
      totalAttempts: 0,
      uniqueStudents: 0,
      avgScore: null,
      highScore: null,
      lowScore: null,
      distribution: [],
    });
  }

  const scores = attempts.map((a) => a.percentage ?? 0);
  const uniqueStudents = new Set(attempts.map((a) => a.studentId)).size;
  const avgScore = scores.reduce((s, n) => s + n, 0) / scores.length;
  const highScore = Math.max(...scores);
  const lowScore = Math.min(...scores);

  const buckets = [
    { label: "0-20", min: 0, max: 20, color: "#ef4444" },
    { label: "21-40", min: 21, max: 40, color: "#f97316" },
    { label: "41-60", min: 41, max: 60, color: "#eab308" },
    { label: "61-80", min: 61, max: 80, color: "#22c55e" },
    { label: "81-100", min: 81, max: 100, color: "#3b82f6" },
  ];

  const distribution = buckets.map((b) => ({
    label: b.label,
    count: scores.filter((s) => s >= b.min && s <= b.max).length,
    color: b.color,
  }));

  return NextResponse.json({
    totalAttempts: attempts.length,
    uniqueStudents,
    avgScore,
    highScore,
    lowScore,
    distribution,
  });
}
