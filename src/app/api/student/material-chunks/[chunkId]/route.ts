import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * UX Wave 2 — fetch the source text for a single MaterialChunk.
 *
 * Used by the citation source-sheet. Validates that the requesting
 * student has read access to the chunk's parent course (via Enrollment).
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ chunkId: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { chunkId } = await params;

  const dbAny = db as unknown as {
    materialChunk?: {
      findUnique: (args: unknown) => Promise<{
        id: string;
        text: string;
        sectionTitle: string | null;
        pageNumber: number | null;
        material: { title: string; courseId: string; sourceUrl: string | null } | null;
      } | null>;
    };
  };
  if (!dbAny.materialChunk) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const chunk = await dbAny.materialChunk.findUnique({
    where: { id: chunkId },
    select: {
      id: true,
      text: true,
      sectionTitle: true,
      pageNumber: true,
      material: { select: { title: true, courseId: true, sourceUrl: true } },
    },
  });
  if (!chunk?.material) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const enrollment = await db.enrollment.findUnique({
    where: {
      courseId_studentId: { courseId: chunk.material.courseId, studentId: session.user.id },
    },
    select: { courseId: true },
  });
  if (!enrollment) return NextResponse.json({ error: "not found" }, { status: 404 });

  return NextResponse.json({
    chunk: {
      chunkId: chunk.id,
      text: chunk.text,
      materialTitle: chunk.material.title,
      sectionTitle: chunk.sectionTitle,
      pageNumber: chunk.pageNumber,
      materialUrl: chunk.material.sourceUrl,
    },
  });
}
