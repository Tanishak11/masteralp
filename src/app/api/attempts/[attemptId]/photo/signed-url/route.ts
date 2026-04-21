import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getStorage } from "@/lib/storage";
import { signUploadHandshake } from "@/lib/services/upload-signing";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";

// ── Direct upload handshake for per-question handwritten photos ──────────
//
// Mirrors /api/materials/upload/signed-url but scoped per-attempt: the student
// calls this for each LONG_ANSWER question they want to answer with a photo
// instead of (or alongside) typed text.
//
// Security checks:
//   • session user must own the attempt
//   • attempt must still be IN_PROGRESS (no photo edits after submit)
//   • mime must be an image (or HEIC from iPhones)
//   • size ≤ 8 MB (plenty for a phone photo; keeps AI-grading token cost sane)
//
// Returns an upload ticket + HMAC so the finalize route can trust the path
// without re-validating every field.

const ALLOWED_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/heic",
  "image/heif",
]);

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB per photo

interface SignedUrlRequest {
  questionId: string;
  fileName: string;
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

  let body: SignedUrlRequest;
  try {
    body = (await req.json()) as SignedUrlRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { questionId, fileName, mimeType, fileSize } = body;
  if (
    !questionId ||
    typeof questionId !== "string" ||
    !fileName ||
    typeof fileName !== "string" ||
    !mimeType ||
    typeof mimeType !== "string" ||
    typeof fileSize !== "number" ||
    !Number.isFinite(fileSize) ||
    fileSize <= 0
  ) {
    return NextResponse.json(
      { error: "questionId, fileName, mimeType, and fileSize are required" },
      { status: 400 }
    );
  }

  if (!ALLOWED_MIMES.has(mimeType.toLowerCase())) {
    return NextResponse.json(
      { error: `Unsupported image type: ${mimeType}` },
      { status: 400 }
    );
  }

  if (fileSize > MAX_BYTES) {
    return NextResponse.json(
      { error: "Image exceeds 8 MB limit" },
      { status: 400 }
    );
  }

  // Verify attempt ownership + status + that the question belongs to this
  // assessment (stops a student targeting an arbitrary questionId).
  const attempt = await db.assessmentAttempt.findFirst({
    where: { id: attemptId, studentId: userId, status: "IN_PROGRESS" },
    select: {
      id: true,
      assessment: { select: { questions: { select: { id: true } } } },
    },
  });
  if (!attempt) {
    return NextResponse.json(
      { error: "Attempt not found or not in progress" },
      { status: 404 }
    );
  }

  const questionBelongs = attempt.assessment.questions.some(
    (q) => q.id === questionId
  );
  if (!questionBelongs) {
    return NextResponse.json(
      { error: "Question does not belong to this assessment" },
      { status: 400 }
    );
  }

  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const nonce = randomBytes(6).toString("hex");
  const relativePath = `attempts/${attemptId}/responses/${questionId}-${nonce}-${safeName}`;

  try {
    const ticket = await getStorage().createSignedUploadUrl(
      relativePath,
      mimeType
    );

    const expiresAt = Date.now() + 30 * 60 * 1000;
    const signature = signUploadHandshake(
      userId,
      relativePath,
      mimeType,
      fileSize,
      expiresAt
    );

    if (!ticket) {
      // Local-dev LocalStorage has no direct upload. Client falls back to
      // a multipart POST — we haven't built that fallback yet; for dev,
      // we return 501 so the student UI can show a helpful message.
      return NextResponse.json(
        {
          supportsDirect: false,
          error:
            "Direct upload is not supported in local dev. Run against Supabase storage to test the photo flow end-to-end.",
        },
        { status: 501 }
      );
    }

    return NextResponse.json({
      supportsDirect: true,
      upload: ticket,
      path: relativePath,
      expiresAt,
      signature,
    });
  } catch (err) {
    logger.error("attempt photo createSignedUploadUrl failed", {
      userId,
      attemptId,
      questionId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Could not prepare upload" },
      { status: 500 }
    );
  }
}
