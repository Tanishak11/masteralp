import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  getStudentInterventions,
  acknowledgeIntervention,
  createIntervention,
} from "@/lib/services/interventions";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET() {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const interventions = await getStudentInterventions(userId);
  return NextResponse.json(interventions);
}

export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId, title, message } = await req.json();
  if (!courseId || !title?.trim()) {
    return NextResponse.json({ error: "Course and title are required" }, { status: 400 });
  }

  const enrollment = await db.enrollment.findFirst({
    where: { courseId, studentId: userId },
    include: { course: { select: { professorId: true } } },
  });
  if (!enrollment) {
    return NextResponse.json({ error: "Not enrolled in this course" }, { status: 403 });
  }

  try {
    const intervention = await createIntervention({
      teacherId: enrollment.course.professorId,
      studentId: userId,
      courseId,
      type: "GENERAL_MESSAGE",
      title: title.trim(),
      message: message?.trim() || undefined,
    });
    return NextResponse.json(intervention);
  } catch (err) {
    logger.error("Failed to create student message", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Failed to send message" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { interventionId } = await req.json();

  try {
    const updated = await acknowledgeIntervention(interventionId, userId);
    return NextResponse.json(updated);
  } catch (err) {
    logger.error("Failed to acknowledge intervention", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to acknowledge" },
      { status: 500 }
    );
  }
}
