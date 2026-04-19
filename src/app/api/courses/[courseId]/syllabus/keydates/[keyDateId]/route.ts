import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";

const GRADED_TYPES = new Set([
  "EXAM",
  "MIDTERM",
  "FINAL",
  "ASSIGNMENT_DUE",
  "PROJECT_DUE",
]);

const rubricCriterionSchema = z.object({
  criterion: z.string().min(1),
  weight: z.number().min(0).max(1).nullable().optional(),
  description: z.string().nullable().optional(),
  maxPoints: z.number().int().nullable().optional(),
});

const patchSchema = z.object({
  type: z
    .enum([
      "EXAM",
      "MIDTERM",
      "FINAL",
      "ASSIGNMENT_DUE",
      "PROJECT_DUE",
      "HOLIDAY",
      "BREAK",
      "DROP_DEADLINE",
      "OTHER",
    ])
    .optional(),
  title: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  date: z.string().datetime().optional(),
  endDate: z.string().datetime().nullable().optional(),
  assessmentId: z.string().nullable().optional(),
  weekId: z.string().nullable().optional(),
  // Graded-deliverable fields.
  gradeWeight: z.number().min(0).max(1).nullable().optional(),
  weightDisplay: z.string().nullable().optional(),
  specText: z.string().nullable().optional(),
  rubricCriteria: z.array(rubricCriterionSchema).nullable().optional(),
  partnerMode: z
    .enum(["individual", "pair", "group", "team"])
    .nullable()
    .optional(),
  estimatedHours: z.number().int().nullable().optional(),
  // Link / unlink resolved taxonomy rows. IDs are validated against the
  // course so a professor can't accidentally link rows from another course.
  addTopicIds: z.array(z.string()).optional(),
  removeTopicIds: z.array(z.string()).optional(),
  addConceptIds: z.array(z.string()).optional(),
  removeConceptIds: z.array(z.string()).optional(),
});

async function requireKeyDate(courseId: string, keyDateId: string, userId: string) {
  return db.syllabusKeyDate.findFirst({
    where: {
      id: keyDateId,
      syllabus: { courseId, course: { professorId: userId } },
    },
  });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ courseId: string; keyDateId: string }> }
) {
  const { courseId, keyDateId } = await params;
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;

  const kd = await requireKeyDate(courseId, keyDateId, auth.userId);
  if (!kd) return apiError("Key date not found", 404);

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await req.json());
  } catch {
    return apiError("Invalid body", 400);
  }

  if (body.assessmentId) {
    const a = await db.assessment.findFirst({
      where: { id: body.assessmentId, courseId },
      select: { id: true },
    });
    if (!a) return apiError("Assessment not in this course", 404);
  }

  // Derive isGraded if the type is changing so downstream consumers stay
  // consistent without a second round-trip to recompute it.
  const nextType = body.type ?? kd.type;
  const nextIsGraded = GRADED_TYPES.has(nextType);

  await db.$transaction(async (tx) => {
    await tx.syllabusKeyDate.update({
      where: { id: keyDateId },
      data: {
        type: body.type,
        title: body.title,
        description: body.description,
        date: body.date ? new Date(body.date) : undefined,
        endDate: body.endDate ? new Date(body.endDate) : body.endDate,
        assessmentId: body.assessmentId,
        weekId: body.weekId,
        gradeWeight: body.gradeWeight,
        weightDisplay: body.weightDisplay,
        specText: body.specText,
        rubricCriteria:
          body.rubricCriteria === undefined
            ? undefined
            : body.rubricCriteria === null
              ? Prisma.JsonNull
              : (body.rubricCriteria as unknown as Prisma.InputJsonValue),
        partnerMode: body.partnerMode,
        estimatedHours: body.estimatedHours,
        isGraded: nextIsGraded,
      },
    });

    for (const id of body.addTopicIds ?? []) {
      const topic = await tx.topic.findFirst({ where: { id, courseId } });
      if (!topic) continue;
      await tx.syllabusKeyDateTopic.upsert({
        where: { keyDateId_extractedName: { keyDateId, extractedName: topic.name } },
        update: { topicId: topic.id, linkSource: "MANUAL", linkConfidence: 1 },
        create: {
          keyDateId,
          topicId: topic.id,
          extractedName: topic.name,
          linkSource: "MANUAL",
          linkConfidence: 1,
        },
      });
    }
    for (const id of body.removeTopicIds ?? []) {
      await tx.syllabusKeyDateTopic.deleteMany({ where: { keyDateId, topicId: id } });
    }

    for (const id of body.addConceptIds ?? []) {
      const concept = await tx.concept.findFirst({ where: { id, courseId } });
      if (!concept) continue;
      await tx.syllabusKeyDateConcept.upsert({
        where: { keyDateId_extractedName: { keyDateId, extractedName: concept.name } },
        update: { conceptId: concept.id, linkSource: "MANUAL", linkConfidence: 1 },
        create: {
          keyDateId,
          conceptId: concept.id,
          extractedName: concept.name,
          linkSource: "MANUAL",
          linkConfidence: 1,
        },
      });
    }
    for (const id of body.removeConceptIds ?? []) {
      await tx.syllabusKeyDateConcept.deleteMany({ where: { keyDateId, conceptId: id } });
    }
  });

  const updated = await db.syllabusKeyDate.findUnique({
    where: { id: keyDateId },
    include: {
      topics: { include: { topic: true } },
      concepts: { include: { concept: true } },
      assessment: { select: { id: true, title: true } },
    },
  });
  return NextResponse.json({ keyDate: updated });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; keyDateId: string }> }
) {
  const { courseId, keyDateId } = await params;
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;

  const kd = await requireKeyDate(courseId, keyDateId, auth.userId);
  if (!kd) return apiError("Key date not found", 404);

  await db.syllabusKeyDate.delete({ where: { id: keyDateId } });
  return NextResponse.json({ ok: true });
}
