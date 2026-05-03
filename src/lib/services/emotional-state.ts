import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

/**
 * Emotional-state detector — Phase 24 (Pillar 8) P-ei/1.
 *
 * Plan §4.8 — auto-detected states beyond the 3-state mood picker.
 * Each maps to a calm intervention (RESCUE phase, hide-Horizon,
 * growth-mindset reframe).
 *
 * Detection rules (data-only — no LLM):
 *   anxiety        → 3+ short blurs (visible span < 30s) in the last
 *                    10 minutes — the student is cycling away from
 *                    the tab repeatedly and quickly. Reads
 *                    StudentFocusEvent (fed by the FocusBeacon).
 *                    Prioritized over discouragement when both fire,
 *                    because the calmer reframe lands first when
 *                    the student is actively spiraling.
 *   discouragement → 4+ wrong in a row in the last 6 answered AND
 *                    confidenceBefore on the streak is dropping
 *                    (last < first by ≥1 point on the 1-5 scale).
 *
 * Overwhelm (open Map + bounce within 8s; scroll past hero 2x) needs
 * a page-route signal stream we don't emit yet — separate slice.
 *
 * Returns the most recent triggering session so callers can route
 * the intervention to the right surface.
 */

const RECENT_WINDOW = 6;
const DISCOURAGEMENT_WRONG_STREAK = 4;
const ANXIETY_WINDOW_MS = 10 * 60 * 1000;
const ANXIETY_SHORT_VISIBLE_MS = 30 * 1000;
const ANXIETY_BLUR_THRESHOLD = 3;

export type EmotionalState = "discouragement" | "anxiety";

export type EmotionalStatus =
  | { state: null }
  | {
      state: "discouragement";
      sessionId: string;
      courseId: string;
      topicName: string;
      wrongStreak: number;
      confidenceDelta: number;
    }
  | {
      state: "anxiety";
      sessionId: string | null;
      courseId: string | null;
      topicName: string | null;
      blurCount: number;
    };

export async function getEmotionalState(
  studentId: string,
): Promise<EmotionalStatus> {
  // Anxiety takes priority — when it fires, the calm-down framing
  // is more urgent than the growth-mindset reframe.
  const anxiety = await detectAnxiety(studentId);
  if (anxiety) return anxiety;

  // Pull the most-recent active or just-completed session that
  // actually has answered questions we can read confidence from.
  const session = await db.studySession
    .findFirst({
      where: {
        studentId,
        sessionVersion: 3,
        status: { in: ["ACTIVE", "COMPLETED"] },
      },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        courseId: true,
        topicName: true,
        questions: {
          where: { isCorrect: { not: null } },
          orderBy: { sortOrder: "desc" },
          take: RECENT_WINDOW,
          select: {
            isCorrect: true,
            confidenceBefore: true,
          },
        },
      },
    })
    .catch((err) => {
      logger.warn("emotional-state: query failed", {
        studentId,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    });

  if (!session || session.questions.length < DISCOURAGEMENT_WRONG_STREAK) {
    return { state: null };
  }

  // Questions came back DESC by sortOrder (newest first); flip to
  // chronological for streak math.
  const chronological = [...session.questions].reverse();

  // Walk from the end of the chronological slice backward to find the
  // length of the trailing wrong-streak.
  let wrongStreak = 0;
  for (let i = chronological.length - 1; i >= 0; i--) {
    if (chronological[i].isCorrect === false) wrongStreak += 1;
    else break;
  }

  if (wrongStreak < DISCOURAGEMENT_WRONG_STREAK) return { state: null };

  // Confidence delta across the wrong-streak: last − first. A negative
  // delta = dropping (the discouragement signal). Skip when confidence
  // wasn't recorded (older flows didn't capture it).
  const streak = chronological.slice(-wrongStreak);
  const firstConf = streak[0].confidenceBefore;
  const lastConf = streak[streak.length - 1].confidenceBefore;
  if (firstConf === null || lastConf === null) return { state: null };
  const confidenceDelta = lastConf - firstConf;
  if (confidenceDelta > -1) return { state: null };

  return {
    state: "discouragement",
    sessionId: session.id,
    courseId: session.courseId,
    topicName: session.topicName,
    wrongStreak,
    confidenceDelta,
  };
}

async function detectAnxiety(
  studentId: string,
): Promise<EmotionalStatus | null> {
  try {
    const since = new Date(Date.now() - ANXIETY_WINDOW_MS);
    const recentBlurs = await db.studentFocusEvent.findMany({
      where: {
        studentId,
        eventType: "tab_blur",
        occurredAt: { gte: since },
        durationMs: { gte: 1, lt: ANXIETY_SHORT_VISIBLE_MS },
      },
      orderBy: { occurredAt: "desc" },
      take: ANXIETY_BLUR_THRESHOLD + 1,
    });
    if (recentBlurs.length < ANXIETY_BLUR_THRESHOLD) return null;

    // Best-effort routing context — if the student has an active V3
    // session, surface it so the banner can offer a "pick up where
    // you stalled" link. Otherwise the banner falls back to a
    // standalone calm message.
    const session = await db.studySession.findFirst({
      where: {
        studentId,
        sessionVersion: 3,
        status: "ACTIVE",
      },
      orderBy: { updatedAt: "desc" },
      select: { id: true, courseId: true, topicName: true },
    });

    return {
      state: "anxiety",
      sessionId: session?.id ?? null,
      courseId: session?.courseId ?? null,
      topicName: session?.topicName ?? null,
      blurCount: recentBlurs.length,
    };
  } catch (err) {
    logger.warn("emotional-state: anxiety detector failed", {
      studentId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}
