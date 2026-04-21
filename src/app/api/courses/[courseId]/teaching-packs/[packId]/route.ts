import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  isErrorResponse,
  notFound,
  requireAuth,
} from "@/lib/api-utils";
import type { TeachingPackContent } from "@/lib/services/teaching-pack-generator";

async function loadPackForOwner(
  packId: string,
  courseId: string,
  userId: string
) {
  const ownsCourse = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });
  if (!ownsCourse) return null;

  const pack = await db.generatedContent.findFirst({
    where: { id: packId, userId, type: "TEACHING_PACK" },
    select: { id: true, title: true, content: true, createdAt: true },
  });
  if (!pack) return null;

  const c = pack.content as unknown as TeachingPackContent;
  if (c.courseId !== courseId) return null;
  return { pack, content: c };
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; packId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { courseId, packId } = await params;
  const loaded = await loadPackForOwner(packId, courseId, userId);
  if (!loaded) return notFound("Teaching pack not found");

  return NextResponse.json({
    pack: {
      id: loaded.pack.id,
      title: loaded.pack.title,
      createdAt: loaded.pack.createdAt.toISOString(),
      content: loaded.content,
    },
  });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; packId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { courseId, packId } = await params;
  const loaded = await loadPackForOwner(packId, courseId, userId);
  if (!loaded) return notFound("Teaching pack not found");

  await db.generatedContent.delete({ where: { id: packId } });
  return NextResponse.json({ success: true });
}
