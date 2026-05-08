import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";

/**
 * GET /api/student/read/[materialId] — Phase 23 (Pillar 5) P-read/1.
 *
 * Powers the Read-Along surface at /student/read/[materialId]. Returns
 * the material's title + course context + the full ordered chunk list
 * (already produced by the existing chunking pipeline).
 *
 * Access rule: the student must either own the material directly
 * (uploaded it) OR be enrolled in the course it belongs to. Materials
 * with neither anchor are 403 — we never expose general-library
 * material to a non-owner without a course tie.
 *
 * Status codes:
 *   200  { ok: true, material, chunks }
 *   403  { ok: false, reason: "not_enrolled" }
 *   404  { ok: false, reason: "not_found" }
 *
 * Out of scope for this slice (lands in P-read/2+):
 *   - Highlight-to-act selection menu (Explain / Quiz me / Note this / I'm confused)
 *   - "Try this yourself" on worked-example chunks
 *   - MaterialEngagementEvent dwell tracking
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ materialId: string }> },
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { materialId } = await params;

  const material = await db.material
    .findUnique({
      where: { id: materialId },
      select: {
        id: true,
        title: true,
        userId: true,
        courseId: true,
      },
    })
    .catch(() => null);

  if (!material) {
    return NextResponse.json(
      { ok: false, reason: "not_found" },
      { status: 404 },
    );
  }

  const ownedByStudent = material.userId === userId;
  let enrolledInCourse = false;
  if (!ownedByStudent && material.courseId) {
    const enrollment = await db.enrollment
      .findUnique({
        where: {
          courseId_studentId: { courseId: material.courseId, studentId: userId },
        },
        select: { courseId: true },
      })
      .catch(() => null);
    enrolledInCourse = enrollment !== null;
  }

  if (!ownedByStudent && !enrolledInCourse) {
    return NextResponse.json(
      { ok: false, reason: "not_enrolled" },
      { status: 403 },
    );
  }

  // Course title — second query because Material doesn't have an
  // inline `course` relation in the Prisma client; cheap join.
  const course = material.courseId
    ? await db.course
        .findUnique({
          where: { id: material.courseId },
          select: { id: true, title: true },
        })
        .catch(() => null)
    : null;

  const rawChunks = await db.materialChunk
    .findMany({
      where: { materialId },
      orderBy: { chunkIndex: "asc" },
      select: {
        // P-read/5 — id is the FK MaterialEngagementEvent.chunkId expects.
        // The page sends it back on dwell beacons.
        id: true,
        chunkIndex: true,
        text: true,
        pageNumber: true,
        sectionTitle: true,
        headingPath: true,
        semanticLabel: true,
      },
    })
    .catch(() => []);

  // P-read/4 — heuristic worked-example detection. The chunking
  // pipeline doesn't tag examples reliably, so we look for the
  // canonical cues in three places: the semanticLabel, the section
  // title, and the chunk text's opening line. Casts a wide net
  // because false positives are cheap (an extra "Try this" CTA on a
  // non-example chunk is mild noise) and false negatives lose the
  // headline interaction.
  const chunks = rawChunks.map((c) => ({
    id: c.id,
    chunkIndex: c.chunkIndex,
    text: c.text,
    pageNumber: c.pageNumber,
    sectionTitle: c.sectionTitle,
    headingPath: c.headingPath,
    isWorkedExample: detectWorkedExample(c),
  }));

  return NextResponse.json({
    ok: true,
    material: {
      id: material.id,
      title: material.title,
      courseId: course?.id ?? null,
      courseTitle: course?.title ?? null,
    },
    chunks,
  });
}

/**
 * Heuristic worked-example detection — Phase 23 P-read/4.
 *
 * Cues we trust most → least:
 *   1. semanticLabel set to anything example-shaped
 *   2. sectionTitle starts with "Example", "Worked Example", "Try"
 *   3. text starts with "Example N." / "Solution:" / numbered step
 *
 * No NLP — the chunker doesn't reliably tag examples and the cost of
 * a missed CTA outweighs the cost of a stray one. If a future
 * structured chunker lands a real `isWorkedExample` flag, drop this.
 */
function detectWorkedExample(c: {
  semanticLabel: string | null;
  sectionTitle: string | null;
  text: string;
}): boolean {
  const label = (c.semanticLabel ?? "").toLowerCase().trim();
  if (
    label === "worked_example" ||
    label === "worked-example" ||
    label === "example" ||
    label === "solution"
  ) {
    return true;
  }
  const section = (c.sectionTitle ?? "").trim();
  if (/^(worked\s+example|example\b|try\s+this)/i.test(section)) return true;
  // Look at just the opening of the chunk text — body matches would
  // false-positive (every prose discussion of an example mentions it).
  const opener = c.text.trim().slice(0, 80);
  if (/^(worked\s+example|example\s+\d+[.:)]|solution\s*:)/i.test(opener)) {
    return true;
  }
  return false;
}
