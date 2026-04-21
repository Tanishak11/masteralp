import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getStorage } from "@/lib/storage";
import { signUploadHandshake } from "@/lib/services/upload-signing";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";

// ── Direct upload handshake for bulk (whole-attempt) submission ──────────
//
// The student attaches a single PDF or image that covers the entire
// assessment — used when they wrote all their answers on paper and scanned
// the whole thing at once. Professor grades manually from this file; AI
// does not attempt to split it per question in v1.

const ALLOWED_MIMES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/heic",
  "image/heif",
]);

const MAX_BYTES = 25 * 1024 * 1024; // 25 MB — larger than per-question because PDFs can be multi-page

interface SignedUrlRequest {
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

  const { fileName, mimeType, fileSize } = body;
  if (
    !fileName ||
    typeof fileName !== "string" ||
    !mimeType ||
    typeof mimeType !== "string" ||
    typeof fileSize !== "number" ||
    !Number.isFinite(fileSize) ||
    fileSize <= 0
  ) {
    return NextResponse.json(
      { error: "fileName, mimeType, and fileSize are required" },
      { status: 400 }
    );
  }

  if (!ALLOWED_MIMES.has(mimeType.toLowerCase())) {
    return NextResponse.json(
      { error: `Unsupported file type: ${mimeType}. Allowed: PDF, PNG, JPEG, WebP, HEIC.` },
      { status: 400 }
    );
  }

  if (fileSize > MAX_BYTES) {
    return NextResponse.json(
      { error: "File exceeds 25 MB limit" },
      { status: 400 }
    );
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

  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const nonce = randomBytes(6).toString("hex");
  const relativePath = `attempts/${attemptId}/bulk-${nonce}-${safeName}`;

  try {
    const ticket = await getStorage().createSignedUploadUrl(relativePath, mimeType);
    const expiresAt = Date.now() + 30 * 60 * 1000;
    const signature = signUploadHandshake(
      userId,
      relativePath,
      mimeType,
      fileSize,
      expiresAt
    );

    if (!ticket) {
      return NextResponse.json(
        {
          supportsDirect: false,
          error:
            "Direct upload is not supported in local dev. Run against Supabase storage to test bulk submission.",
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
    logger.error("bulk createSignedUploadUrl failed", {
      userId,
      attemptId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Could not prepare upload" },
      { status: 500 }
    );
  }
}
