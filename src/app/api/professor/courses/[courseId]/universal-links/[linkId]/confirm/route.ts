import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

/**
 * POST /api/professor/courses/[courseId]/universal-links/[linkId]/confirm
 *
 * Marks a borderline UniversalConceptLink as professor-confirmed:
 *   - reviewedAt = now()
 *   - reviewedBy = caller userId
 *   - source     = 'professor-confirmed'
 *   - mappingConfidence = 1.0  (the rollup uses this as full weight)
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
      reviewedAt: true,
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

  const updated = await db.universalConceptLink.update({
    where: { id: linkId },
    data: {
      reviewedAt: new Date(),
      reviewedBy: session.user.id,
      source: "professor-confirmed",
      mappingConfidence: 1.0,
    },
    select: { id: true, universalConceptId: true },
  });

  try {
    await db.learningEvent.create({
      data: {
        type: "UNIVERSAL_LINK_CONFIRMED",
        userId: session.user.id,
        courseId,
        payload: {
          linkId,
          universalConceptId: updated.universalConceptId,
        },
      },
    });
  } catch (err) {
    logger.warn("universal-link confirm: telemetry event failed", {
      linkId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return NextResponse.json({ ok: true });
}
