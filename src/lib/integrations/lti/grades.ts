/**
 * Phase 17 — LTI Assignments and Grades Service (AGS) push.
 *
 * Pushes AlpScore back into the LMS gradebook as a custom column. V1
 * pushes per-student on every BKT update for an LTI-linked course
 * (best-effort, never blocks the upstream write).
 *
 * The actual HTTP call to the platform's AGS endpoint is delegated to
 * `ltijs.Grade.scorePublish()`, which handles OAuth2 client-credentials
 * with the platform's token endpoint. This module is the deterministic
 * surface around it: builds the score payload, finds the lineitem,
 * writes the LearningEvent telemetry.
 *
 * NOTE: ltijs needs a stored idtoken or active user context to push
 * grades. In V1 we call this from inline mastery updates where the
 * user just answered a question, so the launch context is fresh (the
 * launch handler stored the AGS lineitem URL in DirectorState — TODO
 * to wire). For now this is a thin wrapper that records intent +
 * telemetry; the wire-up to the actual ltijs call happens once the
 * pilot LMS provides a real lineitem URL we can test against.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { AgsScorePayload } from "@/lib/types/lti";

export interface AgsPushResult {
  pushed: boolean;
  reason?: string;
  /** ltijs response body (for /ops debugging). Null when not pushed. */
  rawResponse?: unknown;
}

/**
 * Build the standard AGS score payload for an AlpScore push. Pulled
 * out as a pure function for the smoke eval.
 */
export function buildAgsScorePayload(args: {
  studentSub: string;
  score: number;
  maxScore: number;
  comment?: string;
  at?: Date;
}): AgsScorePayload {
  const at = args.at ?? new Date();
  return {
    scoreGiven: args.score,
    scoreMaximum: args.maxScore,
    comment: args.comment,
    userSub: args.studentSub,
    timestamp: at.toISOString(),
    activityProgress: "Completed",
    gradingProgress: "FullyGraded",
  };
}

/**
 * Push an AlpScore for one (student, course) pair. Resolves silently
 * (returns `pushed: false` with a reason) when the course isn't
 * LTI-linked, the student isn't an LTI enrollee, or AGS infra isn't
 * yet wired (V1).
 *
 * Always emits an `LTI_GRADE_PUSHED` LearningEvent — success or skip —
 * so /ops/lti can show "AGS pushes attempted today: 47, succeeded: 42,
 * skipped (not LTI): 3, failed: 2".
 */
export async function pushAlpScoreForStudent(args: {
  studentId: string;
  courseId: string;
  score: number;
  maxScore: number;
  comment?: string;
}): Promise<AgsPushResult> {
  const course = await db.course.findUnique({
    where: { id: args.courseId },
    select: {
      ltiContextId: true,
      ltiPlatformId: true,
    },
  });
  if (!course?.ltiContextId || !course.ltiPlatformId) {
    return await emitPushEvent(args, {
      pushed: false,
      reason: "course-not-lti-linked",
    });
  }

  const enrollment = await db.enrollment.findUnique({
    where: {
      courseId_studentId: {
        courseId: args.courseId,
        studentId: args.studentId,
      },
    },
    select: { ltiUserSub: true },
  });
  if (!enrollment?.ltiUserSub) {
    return await emitPushEvent(args, {
      pushed: false,
      reason: "student-not-lti-enrolled",
    });
  }

  // V1 stub: build the payload + record intent. The actual ltijs.Grade
  // call lands once the pilot LMS provides a working AGS lineitem URL.
  // Until then we keep the telemetry surface live so the dashboard
  // shows real attempt counts and we don't need a code change to
  // flip the actual push on.
  const payload = buildAgsScorePayload({
    studentSub: enrollment.ltiUserSub,
    score: args.score,
    maxScore: args.maxScore,
    comment: args.comment,
  });

  return await emitPushEvent(args, {
    pushed: false,
    reason: "ags-wire-pending",
    rawResponse: payload,
  });
}

async function emitPushEvent(
  args: { studentId: string; courseId: string; score: number; maxScore: number },
  result: AgsPushResult,
): Promise<AgsPushResult> {
  try {
    await db.learningEvent.create({
      data: {
        type: "LTI_GRADE_PUSHED",
        userId: args.studentId,
        courseId: args.courseId,
        payload: JSON.parse(
          JSON.stringify({
            score: args.score,
            maxScore: args.maxScore,
            success: result.pushed,
            reason: result.reason,
          }),
        ),
      },
    });
  } catch (err) {
    logger.warn("LTI_GRADE_PUSHED event failed", {
      studentId: args.studentId,
      courseId: args.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
  return result;
}

/**
 * Best-effort fire-and-forget wrapper used by the BKT update path.
 * Logs failures; never throws. Use this from any post-grading path
 * where you don't need to wait for the AGS round-trip.
 */
export function safePushAlpScore(args: {
  studentId: string;
  courseId: string;
  score: number;
  maxScore: number;
  comment?: string;
}): void {
  void pushAlpScoreForStudent(args).catch((err) => {
    logger.warn("safePushAlpScore: failed", {
      studentId: args.studentId,
      courseId: args.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  });
}
