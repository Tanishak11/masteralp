import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  isErrorResponse,
  notFound,
  requireAuth,
} from "@/lib/api-utils";
import type { TeachingPackContent } from "@/lib/services/teaching-pack-generator";
import { renderPptx } from "@/lib/services/teaching-pack-pptx";

function safeFilename(s: string): string {
  return (
    s
      .replace(/[^A-Za-z0-9 _\-]+/g, "")
      .replace(/\s+/g, "_")
      .slice(0, 80) || "teaching-pack"
  );
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; packId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { courseId, packId } = await params;

  const ownsCourse = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });
  if (!ownsCourse) return notFound("Course not found");

  const pack = await db.generatedContent.findFirst({
    where: { id: packId, userId, type: "TEACHING_PACK" },
    select: { title: true, content: true },
  });
  if (!pack) return notFound("Teaching pack not found");

  const content = pack.content as unknown as TeachingPackContent;
  if (content.courseId !== courseId) return notFound("Teaching pack not found");

  const buffer = await renderPptx(content.slideDeck.slides, {
    courseCode: content.courseCode,
    courseTitle: content.courseTitle,
    weekLabel: content.weekLabel,
  });

  const filename = safeFilename(pack.title) + ".pptx";

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(buffer.length),
    },
  });
}
