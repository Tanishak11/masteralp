import { db } from "@/lib/db";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { APPROVED_ONLY } from "@/lib/enrollment-filters";
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true, code: true, title: true, term: true },
  });

  if (!course) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }

  const [enrollments, assessments, attempts] = await Promise.all([
    db.enrollment.findMany({
      // Filter to APPROVED — pending/denied students must NOT appear in
      // the gradebook (and would have no graded attempts anyway).
      where: { courseId, ...APPROVED_ONLY },
      include: { student: { select: { id: true, name: true, email: true } } },
      orderBy: { student: { name: "asc" } },
    }),
    db.assessment.findMany({
      where: { courseId },
      select: { id: true, title: true },
      orderBy: { createdAt: "asc" },
    }),
    db.assessmentAttempt.findMany({
      where: { assessment: { courseId }, status: "GRADED" },
      select: { studentId: true, assessmentId: true, percentage: true },
    }),
  ]);

  const scoreMap = new Map<string, number>();
  for (const a of attempts) {
    const key = `${a.studentId}:${a.assessmentId}`;
    const existing = scoreMap.get(key);
    if (existing == null || (a.percentage ?? 0) > existing) {
      scoreMap.set(key, a.percentage ?? 0);
    }
  }

  const header = ["Student Name", "Email", ...assessments.map((a) => a.title), "Average"];
  const rows: string[][] = [];

  for (const e of enrollments) {
    const scores = assessments.map((a) => {
      const score = scoreMap.get(`${e.student.id}:${a.id}`);
      return score != null ? Math.round(score).toString() : "";
    });
    const numericScores = scores.filter((s) => s !== "").map(Number);
    const avg = numericScores.length > 0
      ? Math.round(numericScores.reduce((s, n) => s + n, 0) / numericScores.length).toString()
      : "";
    rows.push([e.student.name, e.student.email, ...scores, avg]);
  }

  const csv = [
    `Grade Export: ${course.code} - ${course.title} (${course.term})`,
    "",
    header.map((h) => `"${h}"`).join(","),
    ...rows.map((row) => row.map((cell) => `"${cell}"`).join(",")),
  ].join("\n");

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv",
      "Content-Disposition": `attachment; filename="${course.code}-grades.csv"`,
    },
  });
}
