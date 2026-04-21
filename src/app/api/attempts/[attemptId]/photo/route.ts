import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getStorage } from "@/lib/storage";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { mergeLongAnswer } from "@/lib/types/attempt-response";

// DELETE /api/attempts/[attemptId]/photo?questionId=...
//
// Removes the handwritten-answer photo for a single question. Preserves
// any typed text the student also entered. Only works while the attempt
// is still IN_PROGRESS — after submit, photos are frozen.

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ attemptId: string }> }
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { attemptId } = await params;
  const questionId = new URL(req.url).searchParams.get("questionId");
  if (!questionId) {
    return NextResponse.json({ error: "questionId is required" }, { status: 400 });
  }

  const attempt = await db.assessmentAttempt.findFirst({
    where: { id: attemptId, studentId: userId, status: "IN_PROGRESS" },
    select: { id: true },
  });
  if (!attempt) {
    return NextResponse.json(
      { error: "Attempt not found or not in progress" },
      { status: 404 }
    );
  }

  const existing = await db.attemptResponse.findUnique({
    where: { attemptId_questionId: { attemptId, questionId } },
    select: { answer: true },
  });
  const priorPath =
    existing?.answer && typeof existing.answer === "object" && "photoStoragePath" in existing.answer
      ? (existing.answer as { photoStoragePath?: string }).photoStoragePath
      : undefined;

  if (priorPath) {
    getStorage()
      .delete(priorPath)
      .catch((err) => {
        logger.warn("Could not delete response photo from storage", {
          priorPath,
          error: err instanceof Error ? err.message : String(err),
        });
      });
  }

  const cleared = mergeLongAnswer(existing?.answer, {
    photoStoragePath: undefined,
    photoMimeType: undefined,
    photoOriginalName: undefined,
    photoTranscript: undefined,
  });

  await db.attemptResponse.upsert({
    where: { attemptId_questionId: { attemptId, questionId } },
    update: { answer: cleared },
    create: { attemptId, questionId, answer: cleared },
  });

  return NextResponse.json({ ok: true });
}
