import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * GET /api/professor/courses/[courseId]/universal-links
 *
 * Returns the borderline (unreviewed) UniversalConceptLinks for this
 * course, sorted strongest-cosine first. Used by the review-queue page
 * to refresh client-side after a confirm/reject.
 *
 * Auth: course's professor or MASTERALP_STAFF.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { courseId } = await params;
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, professorId: true },
  });
  if (!course) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (
    course.professorId !== session.user.id &&
    session.user.role !== "MASTERALP_STAFF"
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const links = await db.universalConceptLink.findMany({
    where: {
      reviewedAt: null,
      source: "embedding",
      concept: { courseId },
    },
    orderBy: { mappingConfidence: "desc" },
    select: {
      id: true,
      mappingConfidence: true,
      createdAt: true,
      concept: { select: { id: true, name: true } },
      universalConcept: {
        select: { id: true, name: true, description: true },
      },
    },
  });

  return NextResponse.json({ links });
}
