import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import {
  requireAuth,
  isErrorResponse,
  parseBody,
  notFound,
  apiError,
} from "@/lib/api-utils";
import { z } from "zod/v4";
import { logger } from "@/lib/logger";

const bulkInterventionSchema = z.object({
  studentIds: z.array(z.string()).min(1, "At least one student required").max(100),
  type: z.enum([
    "REVIEW_TOPIC",
    "PRACTICE_CONCEPT",
    "OFFICE_HOURS",
    "GENERAL_MESSAGE",
    "NOTE",
    "MEETING_REQUEST",
    "CUSTOM_MISSION",
    "RESOURCE_SHARE",
    "ALERT_ACKNOWLEDGMENT",
  ]),
  title: z.string().min(1).max(200),
  message: z.string().min(1).max(2000),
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
    select: { id: true },
  });

  if (!course) return notFound("Course not found");

  const parsed = await parseBody(req, bulkInterventionSchema);
  if (parsed instanceof NextResponse) return parsed;

  const enrollments = await db.enrollment.findMany({
    where: {
      courseId,
      studentId: { in: parsed.studentIds },
    },
    select: { studentId: true },
  });

  const enrolledIds = new Set(enrollments.map((e) => e.studentId));
  const validStudentIds = parsed.studentIds.filter((id) =>
    enrolledIds.has(id)
  );

  if (validStudentIds.length === 0) {
    return apiError("None of the provided students are enrolled in this course", 400);
  }

  const interventions = await db.intervention.createMany({
    data: validStudentIds.map((studentId) => ({
      courseId,
      studentId,
      teacherId: userId,
      type: parsed.type,
      title: parsed.title,
      message: parsed.message,
      status: "ACTIVE" as const,
    })),
  });

  logger.info("Bulk interventions created", {
    courseId,
    professorId: userId,
    count: interventions.count,
    type: parsed.type,
  });

  return NextResponse.json({
    created: interventions.count,
    skipped: parsed.studentIds.length - validStudentIds.length,
  });
}
