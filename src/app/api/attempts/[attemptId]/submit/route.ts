import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { scoreAttempt } from "@/lib/services/scoring";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ attemptId: string }> }
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "STUDENT") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { attemptId } = await params;
  const { responses } = await req.json();

  const attempt = await db.assessmentAttempt.findUnique({
    where: { id: attemptId, studentId: session.user.id },
    include: { assessment: { include: { questions: true } } },
  });

  if (!attempt || attempt.status !== "IN_PROGRESS") {
    return NextResponse.json(
      { error: "Invalid attempt" },
      { status: 400 }
    );
  }

  for (const resp of responses) {
    await db.attemptResponse.upsert({
      where: {
        attemptId_questionId: {
          attemptId,
          questionId: resp.questionId,
        },
      },
      update: {
        answer: resp.answer,
        confidence: resp.confidence || null,
        timeSpent: resp.timeSpent || null,
      },
      create: {
        attemptId,
        questionId: resp.questionId,
        answer: resp.answer,
        confidence: resp.confidence || null,
        timeSpent: resp.timeSpent || null,
      },
    });
  }

  const updatedAttempt = await db.assessmentAttempt.update({
    where: { id: attemptId },
    data: {
      status: "SUBMITTED",
      submittedAt: new Date(),
      duration: Math.floor(
        (Date.now() - new Date(attempt.startedAt).getTime()) / 1000
      ),
    },
  });

  await scoreAttempt(attemptId);

  return NextResponse.json({ attempt: updatedAttempt });
}
