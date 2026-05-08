/**
 * Phase 14 — post-lecture micro-lesson queue.
 *
 * Called from `endLectureSession` after the prof closes the session.
 * Walks the per-concept pulse averages; for any concept whose mean
 * fell below 3, queues a `Mission` of type `MISCONCEPTION_CORRECTION`
 * for each enrolled student so it surfaces in their Today.
 *
 * Best-effort: failures are logged + counted but never abort the
 * session-end flow.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

const LOW_THRESHOLD = 3.0;

export async function queuePostLectureLessons(args: {
  sessionId: string;
  courseId: string;
}): Promise<number> {
  // Aggregate pulses by conceptId.
  const pulses = await db.lecturePulse.findMany({
    where: { sessionId: args.sessionId, conceptId: { not: null } },
    select: { conceptId: true, rating: true },
  });
  if (pulses.length === 0) return 0;

  const byConcept = new Map<string, { sum: number; n: number }>();
  for (const p of pulses) {
    if (!p.conceptId) continue;
    const b = byConcept.get(p.conceptId) ?? { sum: 0, n: 0 };
    b.sum += p.rating;
    b.n++;
    byConcept.set(p.conceptId, b);
  }

  // Find concepts that scored low.
  const lowConcepts: { conceptId: string; avg: number }[] = [];
  for (const [conceptId, b] of byConcept) {
    if (b.n < 3) continue; // need a minimum of 3 pulses to act
    const avg = b.sum / b.n;
    if (avg < LOW_THRESHOLD) lowConcepts.push({ conceptId, avg });
  }
  if (lowConcepts.length === 0) return 0;

  const enrollments = await db.enrollment.findMany({
    where: { courseId: args.courseId, status: "APPROVED" },
    select: { studentId: true },
  });
  if (enrollments.length === 0) return 0;

  // Each student gets one entry in their study plan per low concept —
  // we look up the active StudyPlan first; if there's no plan, we
  // create the events but skip mission creation (no plan to attach to).
  let queued = 0;
  for (const lc of lowConcepts) {
    const concept = await db.concept.findUnique({
      where: { id: lc.conceptId },
      select: { id: true, name: true },
    });
    if (!concept) continue;
    for (const e of enrollments) {
      try {
        const plan = await db.studyPlan.findFirst({
          where: { studentId: e.studentId, courseId: args.courseId, status: "ACTIVE" },
          select: { id: true },
        });
        if (!plan) continue;
        await db.studyMission.create({
          data: {
            planId: plan.id,
            conceptId: concept.id,
            type: "MISCONCEPTION_CORRECTION",
            title: `Review: ${concept.name}`,
            rationale: `From the last lecture, the cohort scored ${lc.avg.toFixed(1)}/5 on this concept. A short remediation pass.`,
            estimatedMinutes: 10,
            topicName: concept.name,
          },
        });
        await db.learningEvent.create({
          data: {
            type: "LECTURE_MICRO_LESSON_QUEUED",
            userId: e.studentId,
            courseId: args.courseId,
            conceptId: concept.id,
            payload: {
              sessionId: args.sessionId,
              avgPulse: lc.avg,
            } as unknown as object,
          },
        });
        queued++;
      } catch (err) {
        logger.warn("queuePostLectureLessons: per-student failure", {
          studentId: e.studentId,
          conceptId: lc.conceptId,
          err: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }
  return queued;
}
