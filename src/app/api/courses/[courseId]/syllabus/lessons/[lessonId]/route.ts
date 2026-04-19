import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";

const patchSchema = z.object({
  title: z.string().min(1).optional(),
  kind: z
    .enum(["LECTURE", "DISCUSSION", "LAB", "RECITATION", "EXAM", "HOLIDAY", "REVIEW", "OTHER"])
    .optional(),
  summary: z.string().nullable().optional(),
  scheduledAt: z.string().datetime().nullable().optional(),
  durationMinutes: z.number().int().nullable().optional(),
  globalLessonNumber: z.number().int().nullable().optional(),
  sortOrder: z.number().int().optional(),
  notesMd: z.string().nullable().optional(),
  // Link/unlink entities — ids must already exist on this course's taxonomy.
  linkTopicIds: z.array(z.string()).optional(),
  unlinkTopicIds: z.array(z.string()).optional(),
  linkConceptIds: z.array(z.string()).optional(),
  unlinkConceptIds: z.array(z.string()).optional(),
  linkObjectiveIds: z.array(z.string()).optional(),
  unlinkObjectiveIds: z.array(z.string()).optional(),
});

async function requireLesson(courseId: string, lessonId: string, userId: string) {
  return db.syllabusLesson.findFirst({
    where: {
      id: lessonId,
      syllabus: { courseId, course: { professorId: userId } },
    },
  });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ courseId: string; lessonId: string }> }
) {
  const { courseId, lessonId } = await params;
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;

  const lesson = await requireLesson(courseId, lessonId, auth.userId);
  if (!lesson) return apiError("Lesson not found", 404);

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await req.json());
  } catch {
    return apiError("Invalid body", 400);
  }

  await db.$transaction(async (tx) => {
    await tx.syllabusLesson.update({
      where: { id: lessonId },
      data: {
        title: body.title,
        kind: body.kind,
        summary: body.summary,
        scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : body.scheduledAt,
        durationMinutes: body.durationMinutes,
        globalLessonNumber: body.globalLessonNumber,
        sortOrder: body.sortOrder,
        notesMd: body.notesMd,
      },
    });

    for (const id of body.linkTopicIds ?? []) {
      const topic = await tx.topic.findFirst({ where: { id, courseId } });
      if (!topic) continue;
      await tx.syllabusLessonTopic.upsert({
        where: { lessonId_extractedName: { lessonId, extractedName: topic.name } },
        update: { topicId: topic.id, linkSource: "MANUAL", linkConfidence: 1 },
        create: {
          lessonId,
          topicId: topic.id,
          extractedName: topic.name,
          linkSource: "MANUAL",
          linkConfidence: 1,
        },
      });
    }
    for (const id of body.unlinkTopicIds ?? []) {
      await tx.syllabusLessonTopic.deleteMany({ where: { lessonId, topicId: id } });
    }

    for (const id of body.linkConceptIds ?? []) {
      const concept = await tx.concept.findFirst({ where: { id, courseId } });
      if (!concept) continue;
      await tx.syllabusLessonConcept.upsert({
        where: { lessonId_extractedName: { lessonId, extractedName: concept.name } },
        update: { conceptId: concept.id, linkSource: "MANUAL", linkConfidence: 1 },
        create: {
          lessonId,
          conceptId: concept.id,
          extractedName: concept.name,
          linkSource: "MANUAL",
          linkConfidence: 1,
        },
      });
    }
    for (const id of body.unlinkConceptIds ?? []) {
      await tx.syllabusLessonConcept.deleteMany({ where: { lessonId, conceptId: id } });
    }

    for (const id of body.linkObjectiveIds ?? []) {
      const objective = await tx.learningObjective.findFirst({ where: { id, courseId } });
      if (!objective) continue;
      const name = `${objective.code} ${objective.description}`.trim();
      await tx.syllabusLessonObjective.upsert({
        where: { lessonId_extractedName: { lessonId, extractedName: name } },
        update: { objectiveId: objective.id, linkSource: "MANUAL", linkConfidence: 1 },
        create: {
          lessonId,
          objectiveId: objective.id,
          extractedName: name,
          linkSource: "MANUAL",
          linkConfidence: 1,
        },
      });
    }
    for (const id of body.unlinkObjectiveIds ?? []) {
      await tx.syllabusLessonObjective.deleteMany({ where: { lessonId, objectiveId: id } });
    }
  });

  const updated = await db.syllabusLesson.findUnique({
    where: { id: lessonId },
    include: {
      topics: { include: { topic: true } },
      concepts: { include: { concept: true } },
      objectives: { include: { objective: true } },
    },
  });
  return NextResponse.json({ lesson: updated });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; lessonId: string }> }
) {
  const { courseId, lessonId } = await params;
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;

  const lesson = await requireLesson(courseId, lessonId, auth.userId);
  if (!lesson) return apiError("Lesson not found", 404);

  await db.syllabusLesson.delete({ where: { id: lessonId } });
  return NextResponse.json({ ok: true });
}
