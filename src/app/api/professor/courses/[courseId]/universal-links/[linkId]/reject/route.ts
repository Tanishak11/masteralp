import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * POST /api/professor/courses/[courseId]/universal-links/[linkId]/reject
 *
 * Deletes a borderline UniversalConceptLink. The Concept goes back to
 * the unlinked pool; the next nightly backfill (or the next time the
 * Concept is touched by the inline linker) will mint a singleton
 * UniversalConcept for it.
 *
 * Auth: course's professor or MASTERALP_STAFF. The link must belong
 * to a Concept in *this* course.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; linkId: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { courseId, linkId } = await params;

  const link = await db.universalConceptLink.findUnique({
    where: { id: linkId },
    select: {
      id: true,
      concept: { select: { courseId: true, course: { select: { professorId: true } } } },
    },
  });
  if (!link) {
    return NextResponse.json({ error: "Link not found" }, { status: 404 });
  }
  if (link.concept.courseId !== courseId) {
    return NextResponse.json(
      { error: "Link does not belong to this course" },
      { status: 403 },
    );
  }
  if (
    link.concept.course.professorId !== session.user.id &&
    session.user.role !== "MASTERALP_STAFF"
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await db.universalConceptLink.delete({ where: { id: linkId } });

  return NextResponse.json({ ok: true });
}
