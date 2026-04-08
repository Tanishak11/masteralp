import { db } from "@/lib/db";
import type { InterventionType } from "@/generated/prisma/enums";
import { logEvent } from "@/lib/services/events";

interface CreateInterventionParams {
  teacherId: string;
  studentId: string;
  courseId: string;
  type: InterventionType;
  title: string;
  message?: string;
  conceptId?: string;
  topicId?: string;
}

export async function createIntervention(params: CreateInterventionParams) {
  const intervention = await db.intervention.create({
    data: {
      teacherId: params.teacherId,
      studentId: params.studentId,
      courseId: params.courseId,
      type: params.type,
      title: params.title,
      message: params.message,
      conceptId: params.conceptId,
      topicId: params.topicId,
    },
  });

  await logEvent({
    type: "INTERVENTION_CREATED",
    userId: params.teacherId,
    courseId: params.courseId,
    conceptId: params.conceptId,
    topicId: params.topicId,
    payload: {
      interventionId: intervention.id,
      studentId: params.studentId,
      interventionType: params.type,
    },
  });

  return intervention;
}

export async function acknowledgeIntervention(
  interventionId: string,
  studentId: string
) {
  const intervention = await db.intervention.findFirst({
    where: { id: interventionId, studentId },
  });

  if (!intervention) throw new Error("Intervention not found");

  const updated = await db.intervention.update({
    where: { id: interventionId },
    data: { status: "ACKNOWLEDGED" },
  });

  await logEvent({
    type: "INTERVENTION_ACKNOWLEDGED",
    userId: studentId,
    courseId: intervention.courseId,
    payload: { interventionId },
  });

  return updated;
}

export async function resolveIntervention(
  interventionId: string,
  teacherId: string
) {
  const intervention = await db.intervention.update({
    where: { id: interventionId },
    data: { status: "RESOLVED", resolvedAt: new Date() },
  });

  await logEvent({
    type: "INTERVENTION_RESOLVED",
    userId: teacherId,
    courseId: intervention.courseId,
    payload: { interventionId },
  });

  return intervention;
}

export async function getStudentInterventions(studentId: string) {
  return db.intervention.findMany({
    where: { studentId, status: { in: ["ACTIVE", "ACKNOWLEDGED"] } },
    include: {
      teacher: { select: { name: true } },
      course: { select: { title: true, code: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getCourseInterventions(courseId: string) {
  return db.intervention.findMany({
    where: { courseId },
    include: {
      teacher: { select: { name: true } },
      student: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}
