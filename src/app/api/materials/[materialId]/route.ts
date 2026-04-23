import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getMaterialDetail, deleteMaterial, reprocessMaterial, reanalyzeMaterial } from "@/lib/services/materials";
import { trackMaterialView } from "@/lib/services/events";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ materialId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId, session } = authResult;

  const { materialId } = await params;
  const material = await getMaterialDetail(materialId, userId, true);
  if (!material) {
    return NextResponse.json({ error: "Material not found" }, { status: 404 });
  }

  // Only track student opens — professor previews aren't "engagement".
  // courseId may be null for materials that live in the general library.
  if (session.user.role === "STUDENT") {
    trackMaterialView({
      userId,
      materialId,
      courseId: material.courseId ?? undefined,
      source: "library",
    });
  }

  return NextResponse.json(material);
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ materialId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { materialId } = await params;

  const material = await db.material.findFirst({
    where: { id: materialId, userId: userId },
  });
  if (!material) {
    return NextResponse.json({ error: "Material not found" }, { status: 404 });
  }

  const body = await req.json();
  const updates: Record<string, unknown> = {};

  if (body.title && typeof body.title === "string") {
    updates.title = body.title.slice(0, 200);
  }
  if (body.folderId !== undefined) {
    updates.folderId = body.folderId || null;
  }
  if (body.courseId !== undefined) {
    updates.courseId = body.courseId || null;
  }
  if (body.tags !== undefined) {
    updates.tags = body.tags;
  }
  if (typeof body.studentUse === "boolean") {
    // Professors toggle this after upload to exclude a material from
    // student-side AI retrieval without having to re-upload it.
    updates.studentUse = body.studentUse;
  }

  if (body.action === "reprocess") {
    await reprocessMaterial(materialId, userId);
    return NextResponse.json({ success: true, message: "Reprocessing started" });
  }

  if (body.action === "reanalyze") {
    const started = await reanalyzeMaterial(materialId, userId);
    if (!started) {
      return NextResponse.json({ error: "Material must be in READY state" }, { status: 400 });
    }
    return NextResponse.json({ success: true, message: "AI analysis started" });
  }

  const updated = await db.material.update({
    where: { id: materialId },
    data: updates,
  });

  return NextResponse.json(updated);
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ materialId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { materialId } = await params;
  const deleted = await deleteMaterial(materialId, userId);

  if (!deleted) {
    return NextResponse.json({ error: "Material not found" }, { status: 404 });
  }

  return NextResponse.json({ success: true });
}
