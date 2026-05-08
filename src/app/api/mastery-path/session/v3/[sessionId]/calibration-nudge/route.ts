import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import { coachAgent } from "@/lib/agents/definitions/council/coach";
import { getStudentTone } from "@/lib/services/emotional-tone";

/**
 * GET /api/mastery-path/session/v3/[sessionId]/calibration-nudge
 *
 * Phase 11 P11/5 — confidence-vs-accuracy mismatch detector.
 *
 * Computes the running delta between mean confidence (1..5
 * normalized to 0..1) and mean accuracy (0..1) over the most recent
 * answered questions. Triggers a Coach-written nudge when the delta
 * exceeds the calibration thresholds:
 *
 *   delta >  +0.40 → "overconfident": guess high, score low
 *   delta <  -0.30 → "underconfident": guess low, score high
 *   else           → no nudge (returns kind: null)
 *
 * Returns: `{ kind: 'overconfident' | 'underconfident' | null, copy: string,
 *             delta: number, sampleSize: number }`.
 *
 * Cheap to call — the orchestrator polls it after every 5 answered
 * questions. Coach call is one warm-tier councilCall so the polling
 * cadence is OK; future P11e adds a server-side cache to avoid
 * re-firing Coach on every poll within the same window.
 */

const NUDGE_WINDOW_SIZE = 8; // most recent N answered questions
const OVERCONFIDENT_THRESHOLD = 0.4;
const UNDERCONFIDENT_THRESHOLD = -0.3;
const MIN_SAMPLE_SIZE = 5; // need at least N answers before nudging

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { sessionId } = await params;

  const session = await db.studySession.findUnique({
    where: { id: sessionId },
    select: {
      studentId: true,
      courseId: true,
      conceptId: true,
      topicName: true,
    },
  });
  if (!session) {
    return NextResponse.json({ error: "session not found" }, { status: 404 });
  }
  if (session.studentId !== userId) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  // Pull recent answered questions with both confidence + correctness.
  const recent = await db.sessionQuestion
    .findMany({
      where: {
        sessionId,
        isCorrect: { not: null },
        confidenceBefore: { not: null },
      },
      orderBy: { answeredAt: "desc" },
      take: NUDGE_WINDOW_SIZE,
      select: { isCorrect: true, confidenceBefore: true },
    })
    .catch(() => []);

  if (recent.length < MIN_SAMPLE_SIZE) {
    return NextResponse.json({
      kind: null,
      copy: "",
      delta: 0,
      sampleSize: recent.length,
    });
  }

  // Normalize confidence (1..5) → 0..1 by dividing by 5
  const meanConfidence =
    recent.reduce((sum, r) => sum + (r.confidenceBefore ?? 3), 0) /
    recent.length /
    5;
  const meanAccuracy =
    recent.reduce((sum, r) => sum + (r.isCorrect ? 1 : 0), 0) / recent.length;
  const delta = meanConfidence - meanAccuracy;

  let kind: "overconfident" | "underconfident" | null = null;
  if (delta > OVERCONFIDENT_THRESHOLD) kind = "overconfident";
  else if (delta < UNDERCONFIDENT_THRESHOLD) kind = "underconfident";

  if (!kind) {
    return NextResponse.json({
      kind: null,
      copy: "",
      delta,
      sampleSize: recent.length,
    });
  }

  // Coach-write the actual student-facing line. Falls back to a
  // calm static line if Coach errors.
  let copy = kind === "overconfident"
    ? "You've been very confident on these — let's verify with a tougher one."
    : "You've been getting them right — give yourself credit.";
  try {
    const tonePreference = await getStudentTone(userId);
    const coachResult = await councilCall({
      agent: coachAgent,
      ctx: { studentId: userId, courseId: session.courseId },
      input: {
        studentId: userId,
        courseId: session.courseId,
        contextLine:
          kind === "overconfident"
            ? `Student's mean confidence is ${(meanConfidence * 100).toFixed(0)}% but mean accuracy is only ${(meanAccuracy * 100).toFixed(0)}% over the last ${recent.length} questions on "${session.topicName}". Write a single warm one-line nudge that names the gap without shaming.`
            : `Student's mean accuracy is ${(meanAccuracy * 100).toFixed(0)}% but mean confidence is only ${(meanConfidence * 100).toFixed(0)}% over the last ${recent.length} questions on "${session.topicName}". Write a single warm one-line nudge encouraging them to credit themselves.`,
        streakDays: null,
        recentPaceMinutesPerDay: null,
        tonePreference,
      },
    });
    if (coachResult.output.encouragement && coachResult.output.encouragement.trim().length > 0) {
      copy = coachResult.output.encouragement;
    }
  } catch (err) {
    logger.warn("/calibration-nudge: Coach call failed, using fallback copy", {
      sessionId,
      kind,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return NextResponse.json({
    kind,
    copy,
    delta,
    sampleSize: recent.length,
  });
}
