import { NextResponse } from "next/server";
import { db } from "@/lib/db";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ courseId: string; assessmentId: string; questionId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId, assessmentId, questionId } = await params;

  const question = await db.question.findFirst({
    where: {
      id: questionId,
      assessmentId,
      assessment: { courseId, course: { professorId: userId } },
    },
  });

  if (!question) {
    return NextResponse.json({ error: "Question not found" }, { status: 404 });
  }

  const body = await req.json();
  const allowedFields = ["prompt", "points", "difficulty", "explanation", "options", "answerKey", "type"] as const;
  const data: Record<string, unknown> = {};

  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      data[field] = body[field];
    }
  }

  const updated = await db.question.update({
    where: { id: questionId },
    data,
    include: {
      topics: { include: { topic: true } },
      concepts: { include: { concept: true } },
      chapters: { include: { chapter: true } },
      objectives: { include: { learningObjective: true } },
    },
  });

  return NextResponse.json({ question: updated });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; assessmentId: string; questionId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId, assessmentId, questionId } = await params;

  const question = await db.question.findFirst({
    where: {
      id: questionId,
      assessmentId,
      assessment: { courseId, course: { professorId: userId } },
    },
  });

  if (!question) {
    return NextResponse.json({ error: "Question not found" }, { status: 404 });
  }

  await db.question.delete({ where: { id: questionId } });

  return NextResponse.json({ deleted: true });
}
