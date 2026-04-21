import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getStorage } from "@/lib/storage";
import { verifyUploadHandshake } from "@/lib/services/upload-signing";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";

// ── Finalize bulk (whole-attempt) submission ─────────────────────────────
//
// After the browser PUTs the full-assessment file to storage, this records
// the path on AssessmentAttempt.bulkSubmissionPath / bulkSubmissionMimeType
// so the professor grading UI can render it in an iframe above the per-
// question rows.

interface FinalizeRequest {
  path: string;
  signature: string;
  expiresAt: number;
  mimeType: string;
  fileSize: number;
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

  const { path, signature, expiresAt, mimeType, fileSize } = body;
  if (!path || !signature || typeof expiresAt !== "number" || !mimeType || typeof fileSize !== "number") {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  const expectedPrefix = `attempts/${attemptId}/bulk-`;
  if (!path.startsWith(expectedPrefix)) {
    logger.warn("Bulk finalize rejected: path prefix mismatch", {
      userId,
      attemptId,
      path,
    });
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  if (!verifyUploadHandshake(userId, path, mimeType, fileSize, expiresAt, signature)) {
    return NextResponse.json(
      { error: "Upload handshake invalid or expired" },
      { status: 400 }
    );
  }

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

  const storage = getStorage();
  const uploaded = await storage.exists(path).catch(() => false);
  if (!uploaded) {
    return NextResponse.json(
      { error: "Upload not found in storage" },
      { status: 400 }
    );
  }

  // Delete any prior bulk file so storage doesn't leak on re-upload.
  if (attempt.bulkSubmissionPath && attempt.bulkSubmissionPath !== path) {
    storage.delete(attempt.bulkSubmissionPath).catch((err) => {
      logger.warn("Could not delete prior bulk submission", {
        path: attempt.bulkSubmissionPath,
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }

  await db.assessmentAttempt.update({
    where: { id: attemptId },
    data: {
      bulkSubmissionPath: path,
      bulkSubmissionMimeType: mimeType,
    },
  });

  return NextResponse.json({ ok: true });
}
