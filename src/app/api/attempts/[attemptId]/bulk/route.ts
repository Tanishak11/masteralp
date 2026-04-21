import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getStorage } from "@/lib/storage";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";

// DELETE /api/attempts/[attemptId]/bulk — removes the whole-attempt submission
// file. Only while IN_PROGRESS.

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ attemptId: string }> }
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { attemptId } = await params;

  const attempt = await db.assessmentAttempt.findFirst({
    where: { id: attemptId, studentId: userId, status: "IN_PROGRESS" },
    select: { id: true, bulkSubmissionPath: true },
  });
  if (!attempt) {
    return NextResponse.json(
      { error: "Attempt not found or not in progress" },
      { status: 404 }
    );
  }

  if (attempt.bulkSubmissionPath) {
    getStorage()
      .delete(attempt.bulkSubmissionPath)
      .catch((err) => {
        logger.warn("Could not delete bulk submission from storage", {
          path: attempt.bulkSubmissionPath,
          error: err instanceof Error ? err.message : String(err),
        });
      });
  }

  await db.assessmentAttempt.update({
    where: { id: attemptId },
    data: { bulkSubmissionPath: null, bulkSubmissionMimeType: null },
  });

  return NextResponse.json({ ok: true });
}
