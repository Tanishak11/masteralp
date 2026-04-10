import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { logger } from "@/lib/logger";
import { getStorage } from "@/lib/storage";
import { isAllowedMimeType, isAllowedFileSize } from "@/lib/services/materials";
import { signUploadHandshake } from "@/lib/services/upload-signing";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";

// ── Direct upload handshake ──────────────────────────────────────────────
//
// The browser POSTs file metadata here BEFORE sending any bytes. We:
//   1. validate auth, mime type, and file size
//   2. mint a fresh storage path scoped to `materials/{userId}/...`
//   3. ask the storage provider for a one-time signed upload URL
//   4. sign the path+userId with an HMAC so `/finalize` can trust it
//   5. return everything the client needs to PUT the file directly to
//      Supabase Storage — bypassing Vercel's ~4.5 MB serverless body limit
//      that would otherwise reject any large material upload.
//
// If the provider doesn't support direct upload (local dev LocalStorage),
// we return `{ supportsDirect: false }` so the client falls back to
// multipart POST against the legacy `/api/materials/upload` route, which
// works fine locally because Vercel's body limit doesn't apply.

interface SignedUrlRequest {
  fileName: string;
  mimeType: string;
  fileSize: number;
}

export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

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

  if (!isAllowedMimeType(mimeType)) {
    return NextResponse.json(
      {
        error: `Unsupported file type: ${mimeType}. Supported: PDF, DOCX, TXT, Markdown`,
      },
      { status: 400 }
    );
  }

  if (!isAllowedFileSize(fileSize)) {
    return NextResponse.json(
      { error: "File exceeds 50MB limit" },
      { status: 400 }
    );
  }

  // Build a deterministic, collision-resistant path scoped to this user.
  // The nonce stops users from overwriting each other's pending uploads or
  // reusing a finalized path.
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const nonce = randomBytes(8).toString("hex");
  const relativePath = `materials/${userId}/${Date.now()}-${nonce}-${safeName}`;

  try {
    const ticket = await getStorage().createSignedUploadUrl(
      relativePath,
      mimeType
    );

    // Handshake expires in 30 minutes — long enough for slow mobile uploads,
    // short enough that abandoned handshakes are effectively unusable.
    const expiresAt = Date.now() + 30 * 60 * 1000;
    const signature = signUploadHandshake(
      userId,
      relativePath,
      mimeType,
      fileSize,
      expiresAt
    );

    if (!ticket) {
      // Provider doesn't support direct upload (e.g. LocalStorage in dev).
      // Tell the client to fall back to the legacy multipart route.
      return NextResponse.json({
        supportsDirect: false,
        path: relativePath,
        expiresAt,
        signature,
      });
    }

    return NextResponse.json({
      supportsDirect: true,
      upload: ticket,
      path: relativePath,
      expiresAt,
      signature,
    });
  } catch (err) {
    logger.error("createSignedUploadUrl failed", {
      userId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Could not prepare upload" },
      { status: 500 }
    );
  }
}
