import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import {
  generateCourseReport,
  getReportsForCourse,
  formatReportAsCsv,
} from "@/lib/services/reports";
import { NextResponse } from "next/server";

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
  });
  if (!course) {
    return apiError("Course not found", 404);
  }

  const reports = await getReportsForCourse(courseId);
  return NextResponse.json(reports);
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
  });
  if (!course) {
    return apiError("Course not found", 404);
  }

  const { format } = (await req.json().catch(() => ({}))) as { format?: string };

  try {
    const report = await generateCourseReport(courseId, userId);

    if (format === "csv") {
      const csv = formatReportAsCsv(report);
      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv",
          "Content-Disposition": `attachment; filename="${report.course.code}-report.csv"`,
        },
      });
    }

    return NextResponse.json(report);
  } catch (err) {
    logger.error("Report generation failed", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to generate report" },
      { status: 500 }
    );
  }
}
