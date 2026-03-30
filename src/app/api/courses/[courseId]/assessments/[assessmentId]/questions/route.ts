import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod/v4";

const createQuestionSchema = z.object({
  type: z.enum([
    "MULTIPLE_CHOICE",
    "MULTIPLE_SELECT",
    "TRUE_FALSE",
    "SHORT_ANSWER",
    "LONG_ANSWER",
  ]),
  prompt: z.string().min(1),
  points: z.number().positive().default(1),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).default("MEDIUM"),
  explanation: z.string().optional(),
  answerKey: z.unknown().optional(),
  rubric: z.string().optional(),
  baselineAnswer: z.string().optional(),
  options: z.unknown().optional(),
  topicIds: z.array(z.string()).optional(),
  conceptIds: z.array(z.string()).optional(),
  chapterIds: z.array(z.string()).optional(),
  objectiveIds: z.array(z.string()).optional(),
});

export async function POST(
  req: Request,
  {
    params,
  }: { params: Promise<{ courseId: string; assessmentId: string }> }
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "PROFESSOR") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { assessmentId } = await params;
  const body = await req.json();
  const parsed = createQuestionSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const {
    topicIds,
    conceptIds,
    chapterIds,
    objectiveIds,
    ...questionData
  } = parsed.data;

  const questionCount = await db.question.count({
    where: { assessmentId },
  });

  const question = await db.question.create({
    data: {
      ...questionData,
      answerKey: questionData.answerKey as object | undefined,
      options: questionData.options as object | undefined,
      assessmentId,
      sortOrder: questionCount,
      topics: topicIds?.length
        ? { create: topicIds.map((id) => ({ topicId: id })) }
        : undefined,
      concepts: conceptIds?.length
        ? { create: conceptIds.map((id) => ({ conceptId: id })) }
        : undefined,
      chapters: chapterIds?.length
        ? { create: chapterIds.map((id) => ({ chapterId: id })) }
        : undefined,
      objectives: objectiveIds?.length
        ? {
            create: objectiveIds.map((id) => ({
              learningObjectiveId: id,
            })),
          }
        : undefined,
    },
    include: {
      topics: { include: { topic: true } },
      concepts: { include: { concept: true } },
      chapters: { include: { chapter: true } },
      objectives: { include: { learningObjective: true } },
    },
  });

  return NextResponse.json({ question }, { status: 201 });
}
