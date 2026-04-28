import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import {
  listMaterialCandidates,
  listQuestionCandidates,
  reviewQueueSummary,
} from "@/lib/services/materials-growth";
import { findAdoptableConcepts } from "@/lib/services/cross-course-pollination";

export const dynamic = "force-dynamic";

/**
 * Phase 25 — GET /api/professor/courses/[courseId]/review
 *
 * Returns the three review tabs in one shot: pending material
 * candidates, pending question candidates, and adoption invites
 * (cross-course-pollination is a stub for now).
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId, session } = authResult;
  const role = session.user.role;

  const { courseId } = await params;

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, professorId: true },
  });
  if (!course) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }
  if (course.professorId !== userId && role !== "MASTERALP_STAFF") {
    return NextResponse.json(
      { error: "Only the course's professor can view the review queue" },
      { status: 403 },
    );
  }

  const [materials, questions, adoptionInvites, summary] = await Promise.all([
    listMaterialCandidates(courseId),
    listQuestionCandidates(courseId),
    findAdoptableConcepts(courseId),
    reviewQueueSummary(courseId),
  ]);

  return NextResponse.json({
    summary,
    materials,
    questions,
    adoptionInvites,
  });
}
