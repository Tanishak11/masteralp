import { NextResponse } from "next/server";
import { db } from "@/lib/db";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function PUT(
  req: Request,
  { params }: { params: Promise<{ courseId: string; assessmentId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId, assessmentId } = await params;

  const assessment = await db.assessment.findFirst({
    where: { id: assessmentId, courseId, course: { professorId: userId } },
    select: { id: true },
  });

  if (!assessment) {
    return NextResponse.json({ error: "Assessment not found" }, { status: 404 });
  }

  const body = await req.json();
  const questionIds: string[] = body.questionIds;

  if (!Array.isArray(questionIds)) {
    return NextResponse.json({ error: "questionIds array required" }, { status: 400 });
  }

  await db.$transaction(
    questionIds.map((id, index) =>
      db.question.update({
        where: { id },
        data: { sortOrder: index },
      })
    )
  );

  return NextResponse.json({ reordered: true });
}
