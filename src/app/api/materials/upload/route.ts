import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getStorage } from "@/lib/storage";
import { isAllowedMimeType, isAllowedFileSize, processMaterial } from "@/lib/services/materials";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  try {
    const formData = await req.formData();
    const files = formData.getAll("files") as File[];
    const folderId = formData.get("folderId") as string | null;
    const courseId = formData.get("courseId") as string | null;
    // When the professor opts a batch out, the client sends "false" in the
    // studentUse field. Any other value — including omission — defaults to
    // true so legacy clients keep current behavior.
    const studentUse = formData.get("studentUse") !== "false";

    if (!files || files.length === 0) {
      return NextResponse.json({ error: "No files provided" }, { status: 400 });
    }

    if (files.length > 10) {
      return NextResponse.json({ error: "Maximum 10 files per upload" }, { status: 400 });
    }

    const storage = getStorage();
    const results: { id: string; title: string; status: string }[] = [];
    const errors: { fileName: string; error: string }[] = [];

    for (const file of files) {
      if (!isAllowedMimeType(file.type)) {
        errors.push({
          fileName: file.name,
          error: `Unsupported file type: ${file.type}. Supported: PDF, DOCX, TXT, Markdown`,
        });
        continue;
      }

      if (!isAllowedFileSize(file.size)) {
        errors.push({
          fileName: file.name,
          error: "File exceeds 50MB limit",
        });
        continue;
      }

      const safeFileName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const relativePath = `materials/${userId}/${safeFileName}`;

      const buffer = Buffer.from(await file.arrayBuffer());
      await storage.save(relativePath, buffer, file.type);

      const titleFromName = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]/g, " ");

      const material = await db.material.create({
        data: {
          userId,
          folderId: folderId || undefined,
          courseId: courseId || undefined,
          title: titleFromName,
          originalFileName: file.name,
          mimeType: file.type,
          fileSize: file.size,
          storagePath: relativePath,
          processingStatus: "PENDING",
          studentUse,
        },
      });

      results.push({
        id: material.id,
        title: material.title,
        status: "PENDING",
      });

      processMaterial(material.id).catch((err) => {
        logger.error("Background processing failed for material", { materialId: material.id, error: err instanceof Error ? err.message : String(err) });
      });
    }

    return NextResponse.json({ materials: results, errors }, { status: 201 });
  } catch (err) {
    logger.error("Upload error", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
