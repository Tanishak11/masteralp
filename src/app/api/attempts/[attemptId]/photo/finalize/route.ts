import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getStorage } from "@/lib/storage";
import { verifyUploadHandshake } from "@/lib/services/upload-signing";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { mergeLongAnswer } from "@/lib/types/attempt-response";

// ── Finalize handwritten-answer photo upload ─────────────────────────────
//
// Called after the browser has PUT the image directly to storage. We
// re-verify everything signed-url minted, then merge the photo reference
// into AttemptResponse.answer (preserving any typed text already there).
//
// We don't trigger grading here — grading happens on attempt submit,
// when the full picture of typed text + photo per question is known.

interface FinalizeRequest {
  questionId: string;
  path: string;
  signature: string;
  expiresAt: number;
  mimeType: string;
  fileSize: number;
  originalFileName: string;
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ attemptId: string }> }
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { attemptId } = await params;

  let body: FinalizeRequest;
  try {
    body = (await req.json()) as FinalizeRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { questionId, path, signature, expiresAt, mimeType, fileSize, originalFileName } = body;
  if (
    !questionId ||
    !path ||
    !signature ||
    typeof expiresAt !== "number" ||
    !mimeType ||
    typeof fileSize !== "number" ||
    !originalFileName
  ) {
    return NextResponse.json(
      { error: "Missing required fields" },
      { status: 400 }
    );
  }

  // Path must live under this attempt's namespace.
  const expectedPrefix = `attempts/${attemptId}/responses/${questionId}-`;
  if (!path.startsWith(expectedPrefix)) {
    logger.warn("Photo finalize rejected: path prefix mismatch", {
      userId,
      attemptId,
      path,
    });
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  // HMAC binds userId+path+mime+size+expiry so this call cannot be tampered.
  if (!verifyUploadHandshake(userId, path, mimeType, fileSize, expiresAt, signature)) {
    return NextResponse.json(
      { error: "Upload handshake invalid or expired" },
      { status: 400 }
    );
  }

  // Ownership + status check (belt and braces — signed-url already checked).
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

  // Prove the file actually landed in storage before we record the pointer.
  const storage = getStorage();
  const uploaded = await storage.exists(path).catch(() => false);
  if (!uploaded) {
    return NextResponse.json(
      { error: "Upload not found in storage" },
      { status: 400 }
    );
  }

  // Upsert the response row, merging into any existing typed-text payload.
  const existing = await db.attemptResponse.findUnique({
    where: { attemptId_questionId: { attemptId, questionId } },
    select: { answer: true },
  });

  // If a prior photo existed, delete its file so storage doesn't leak.
  const priorPath =
    existing?.answer && typeof existing.answer === "object" && "photoStoragePath" in existing.answer
      ? (existing.answer as { photoStoragePath?: string }).photoStoragePath
      : undefined;
  if (priorPath && priorPath !== path) {
    storage.delete(priorPath).catch((err) => {
      logger.warn("Could not delete prior response photo", {
        priorPath,
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }

  const mergedAnswer = mergeLongAnswer(existing?.answer, {
    photoStoragePath: path,
    photoMimeType: mimeType,
    photoOriginalName: originalFileName,
    // Clear any stale transcript so we don't display AI reading of an old photo.
    photoTranscript: undefined,
  });

  await db.attemptResponse.upsert({
    where: { attemptId_questionId: { attemptId, questionId } },
    update: { answer: mergedAnswer },
    create: { attemptId, questionId, answer: mergedAnswer },
  });

  return NextResponse.json({ ok: true });
}
