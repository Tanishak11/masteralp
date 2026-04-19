import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { startSession } from "@/lib/services/session-engine";

// ───────────────────────────────────────────────────────────────────────────
//  POST /api/courses/[courseId]/deliverables/[keyDateId]/study
//
//  Spawn a study session scoped to this deliverable's concept set. Picks
//  the student's weakest-mastery linked concept as the session's topicName
//  (the existing session engine then interleaves prerequisites and
//  related concepts from there).
//
//  Returns the new session's initial state, which the client redirects
//  into the normal session UI. Reuses `startSession` from session-engine
//  so we don't fork the Mastery Path v2 pipeline.
// ───────────────────────────────────────────────────────────────────────────

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; keyDateId: string }> }
) {
  const { courseId, keyDateId } = await params;
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const enrollment = await db.enrollment.findFirst({
    where: { courseId, studentId: userId },
    select: { id: true },
  });
  if (!enrollment) return apiError("Not enrolled in this course", 404);

  const keyDate = await db.syllabusKeyDate.findFirst({
    where: {
      id: keyDateId,
      syllabus: { courseId, isPublished: true },
      isGraded: true,
    },
    include: {
      concepts: {
        where: { conceptId: { not: null } },
        include: { concept: { select: { id: true, name: true } } },
      },
      topics: {
        where: { topicId: { not: null } },
        include: { topic: { select: { id: true, name: true } } },
      },
    },
  });
  if (!keyDate) return apiError("Deliverable not found", 404);

  // Pick the weakest linked concept as the starting topic so the session
  // engine pulls the most-needed prerequisites. Fall back to any linked
  // topic name, then to the deliverable title as a last resort so a bare
  // deliverable without linked concepts still starts SOMETHING.
  const conceptIds = keyDate.concepts
    .map((c) => c.conceptId)
    .filter((id): id is string => id !== null);

  let topicName: string | null = null;

  if (conceptIds.length > 0) {
    const masteryRows = await db.conceptMastery.findMany({
      where: { studentId: userId, conceptId: { in: conceptIds } },
      select: { conceptId: true, score: true },
    });
    const masteryByConcept = new Map(masteryRows.map((m) => [m.conceptId, m.score]));
    let weakest: { conceptId: string; score: number; name: string } | null = null;
    for (const link of keyDate.concepts) {
      if (!link.concept) continue;
      const score = masteryByConcept.get(link.conceptId!) ?? 0;
      if (!weakest || score < weakest.score) {
        weakest = { conceptId: link.conceptId!, score, name: link.concept.name };
      }
    }
    if (weakest) topicName = weakest.name;
  }

  if (!topicName && keyDate.topics.length > 0) {
    topicName = keyDate.topics[0].topic?.name ?? null;
  }

  if (!topicName) {
    return apiError(
      "This deliverable has no linked topics or concepts yet. Ask your professor to link it before starting a study session.",
      409
    );
  }

  try {
    const state = await startSession(userId, courseId, topicName);
    return NextResponse.json({ ...state, topicName });
  } catch (err) {
    console.error("[deliverable/study]", err);
    return apiError("Failed to start study session", 500);
  }
}
