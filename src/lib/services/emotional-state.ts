import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

/**
 * Emotional-state detector — Phase 24 (Pillar 8) P-ei/1.
 *
 * Plan §4.8 — three auto-detected states beyond the 3-state mood
 * picker. Each maps to a calm intervention (RESCUE phase, hide-Horizon,
 * growth-mindset reframe). This first slice ships the **detection**
 * for `discouragement`, the cleanest signal pattern from existing
 * data. The other two states (anxiety, overwhelm) need
 * `StudentFocusEvent` aggregates that don't have enough history yet.
 *
 * Detection rules (data-only — no LLM):
 *   discouragement → 4+ wrong in a row in the last 6 answered
 *                    AND confidenceBefore on the streak is dropping
 *                    (last < first by ≥1 point on the 1-5 scale).
 *
 * Returns the most recent triggering session so callers can route
 * the intervention to the right surface.
 */

const RECENT_WINDOW = 6;
const DISCOURAGEMENT_WRONG_STREAK = 4;

export type EmotionalState = "discouragement";

export type EmotionalStatus =
  | { state: null }
  | {
      state: EmotionalState;
      sessionId: string;
      courseId: string;
      topicName: string;
      wrongStreak: number;
      confidenceDelta: number;
    };

export async function getEmotionalState(
  studentId: string,
): Promise<EmotionalStatus> {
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
