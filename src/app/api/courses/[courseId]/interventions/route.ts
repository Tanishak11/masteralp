import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import {
  createIntervention,
  getCourseInterventions,
} from "@/lib/services/interventions";
import { NextResponse } from "next/server";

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

  const interventions = await getCourseInterventions(courseId);
  return NextResponse.json(interventions);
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

  const body = await req.json();

  try {
    const intervention = await createIntervention({
      teacherId: userId,
      studentId: body.studentId,
      courseId,
      type: body.type,
      title: body.title,
      message: body.message,
      conceptId: body.conceptId,
      topicId: body.topicId,
    });
    return NextResponse.json(intervention);
  } catch (err) {
    logger.error("Failed to create intervention", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to create intervention" },
      { status: 500 }
    );
  }
}
