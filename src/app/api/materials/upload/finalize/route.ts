import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getStorage } from "@/lib/storage";
import {
  isAllowedMimeType,
  isAllowedFileSize,
  processMaterial,
} from "@/lib/services/materials";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { verifyUploadHandshake } from "@/lib/services/upload-signing";

// ── Finalize a direct upload ─────────────────────────────────────────────
//
// After the browser has PUT the file bytes directly to Supabase Storage,
// it calls this endpoint with the signed handshake it received from
// /api/materials/upload/signed-url. We re-verify:
//
//   • the auth session matches the userId baked into the signature
//   • the storage path is prefixed with `materials/{userId}/...`
//   • the HMAC matches (nobody tampered with path / size / mime)
//   • the object actually exists in storage (nobody's finalizing a
//     path they never uploaded to)
//
// Only then do we create the Material row and kick off background
// processing — which keeps ghost rows out of the DB if an upload fails
// or is abandoned.

interface FinalizeRequest {
  path: string;
  signature: string;
  expiresAt: number;
  title?: string;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
  folderId?: string | null;
  courseId?: string | null;
  /** Optional. When false, the material is excluded from every
   *  student-facing AI retrieval path. Defaults to true. */
  studentUse?: boolean;
}

export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  let body: FinalizeRequest;
  try {
    body = (await req.json()) as FinalizeRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const {
    path,
    signature,
    expiresAt,
    originalFileName,
    mimeType,
    fileSize,
    folderId,
    courseId,
    studentUse,
  } = body;

  if (
    !path ||
    typeof path !== "string" ||
    !signature ||
    typeof signature !== "string" ||
    typeof expiresAt !== "number" ||
    !originalFileName ||
    !mimeType ||
    typeof fileSize !== "number"
  ) {
    return NextResponse.json(
      { error: "Missing required fields" },
      { status: 400 }
    );
  }

  // Defense in depth: the path *must* live under this user's namespace.
  const expectedPrefix = `materials/${userId}/`;
  if (!path.startsWith(expectedPrefix)) {
    logger.warn("Finalize rejected: path prefix mismatch", { userId, path });
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  if (!isAllowedMimeType(mimeType) || !isAllowedFileSize(fileSize)) {
    return NextResponse.json(
      { error: "Invalid mime type or file size" },
      { status: 400 }
    );
  }

  // HMAC replay/tamper guard — the signed-url handshake bound userId, path,
  // mime and size together, so changing any of them here would fail.
  if (
    !verifyUploadHandshake(userId, path, mimeType, fileSize, expiresAt, signature)
  ) {
    logger.warn("Finalize rejected: signature mismatch or expired", {
      userId,
      path,
    });
    return NextResponse.json(
      { error: "Upload handshake invalid or expired" },
      { status: 400 }
    );
  }

  // Confirm the client actually uploaded. Prevents finalize-without-upload
  // from creating ghost Material rows that point at nothing.
  const storage = getStorage();
  const uploaded = await storage.exists(path).catch(() => false);
  if (!uploaded) {
    return NextResponse.json(
      { error: "Upload not found in storage" },
      { status: 400 }
    );
  }

  const titleFromName =
    body.title?.trim() ||
    originalFileName.replace(/\.[^/.]+$/, "").replace(/[_-]/g, " ");

  try {
    const material = await db.material.create({
      data: {
        userId,
        folderId: folderId || undefined,
        courseId: courseId || undefined,
        title: titleFromName,
        originalFileName,
        mimeType,
        fileSize,
        storagePath: path,
        processingStatus: "PENDING",
        // Explicit false disables student-side AI use; anything else
        // (undefined included) defaults to true via the DB default.
        studentUse: studentUse === false ? false : true,
      },
    });

    processMaterial(material.id).catch((err) => {
      logger.error("Background processing failed for material", {
        materialId: material.id,
        error: err instanceof Error ? err.message : String(err),
      });
    });

    return NextResponse.json(
      {
        material: {
          id: material.id,
          title: material.title,
          status: "PENDING",
        },
      },
      { status: 201 }
    );
  } catch (err) {
    logger.error("Finalize upload failed", {
      userId,
      path,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Could not finalize upload" },
      { status: 500 }
    );
  }
}
