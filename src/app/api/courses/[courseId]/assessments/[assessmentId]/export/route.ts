import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, notFound } from "@/lib/api-utils";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; assessmentId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId, assessmentId } = await params;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { code: true },
  });
  if (!course) return notFound("Course not found");

  const assessment = await db.assessment.findFirst({
    where: { id: assessmentId, courseId },
    select: { title: true },
  });
  if (!assessment) return notFound("Assessment not found");

  const attempts = await db.assessmentAttempt.findMany({
    where: {
      assessmentId,
      status: { in: ["GRADED", "SUBMITTED", "REVIEWED"] },
    },
    include: {
      student: { select: { name: true, email: true } },
      responses: {
        include: {
          question: { select: { prompt: true, type: true, points: true } },
        },
      },
    },
    orderBy: { submittedAt: "desc" },
  });

  const headers = [
    "Student Name",
    "Student Email",
    "Attempt Status",
    "Total Score",
    "Max Possible",
    "Percentage",
    "Started At",
    "Submitted At",
    "Duration (min)",
  ];

  const rows = attempts.map((a) => [
    a.student.name,
    a.student.email,
    a.status,
    a.totalScore?.toString() ?? "",
    a.maxPossible?.toString() ?? "",
    a.percentage != null ? `${Math.round(a.percentage)}%` : "",
    a.startedAt.toISOString(),
    a.submittedAt?.toISOString() ?? "",
    a.duration ? Math.round(a.duration / 60).toString() : "",
  ]);

  const csv = [
    headers.join(","),
    ...rows.map((row) =>
      row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")
    ),
  ].join("\n");

  const filename = `${course.code}-${assessment.title.replace(/[^a-zA-Z0-9]/g, "-")}-results.csv`;

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
