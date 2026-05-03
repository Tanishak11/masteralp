import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getPreferences } from "@/lib/services/preferences";
import { councilCall } from "@/lib/agents/council/dispatch";
import { coachDormantReentryAgent } from "@/lib/agents/definitions/council";
import { getStudentTone } from "@/lib/services/emotional-tone";

/**
 * Re-engagement status — Phase 24 (Pillar 10) P-reengage/1 + /1.5.
 *
 * Plan §4.10: students drift. Most ed-tech responds with notifications
 * + streak guilt. The 100× version uses *the right friction* — warm,
 * intelligent, easy-to-decline. This service computes the calm-tier
 * banner that lands at the top of /today when the student's been away.
 *
 * Tiers:
 *   paused_by_choice  → student opted in via /coach > settings
 *                       (pauseUntil > now). Overrides everything else
 *                       — no double banner.
 *   <2d off           → null (active — no banner)
 *   2-4d off          → gentle  ("Welcome back. Just 5 minutes is enough.")
 *   5-13d off         → paused  ("Atlas paused your plan — start fresh.")
 *   ≥14d off          → dormant (placeholder copy until P-reengage/2 ships
 *                                personalized Coach re-entry)
 *
 * Cold-start (no completed sessions ever) returns `null` — the
 * YesterdayCard + dashboard onboarding handle the "no sessions yet"
 * path.
 */

export type ReengagementTier =
  | "paused_by_choice"
  | "gentle"
  | "paused"
  | "dormant";

export type ReengagementStatus =
  | { tier: null; daysSinceLast: number | null }
  | {
      tier: "paused_by_choice";
      pausedUntil: string;
    }
  | {
      tier: "gentle" | "paused";
      daysSinceLast: number;
      lastSessionAt: string;
    }
  | {
      tier: "dormant";
      daysSinceLast: number;
      lastSessionAt: string;
      /** Phase 24 P-reengage/2 — personalized welcome from the Coach
       *  agent. Null when the agent failed; the banner falls back to
       *  the static dormant copy. */
      personalizedLine: string | null;
    };

const GENTLE_FROM_DAYS = 2;
const PAUSED_FROM_DAYS = 5;
const DORMANT_FROM_DAYS = 14;

export async function getReengagementStatus(
  studentId: string,
): Promise<ReengagementStatus> {
  // Fetch preferences in parallel with the session lookup. The pause
  // check overrides absence detection (one banner, not two), but we
  // still need daysSinceLast for the absence-tier path so do both.
  const [prefs, last] = await Promise.all([
    getPreferences(studentId).catch((err) => {
      logger.warn("reengagement: preferences read failed", {
        studentId,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }),
    db.studySession
      .findFirst({
        where: { studentId, status: "COMPLETED", completedAt: { not: null } },
        orderBy: { completedAt: "desc" },
        select: { completedAt: true },
      })
      .catch((err) => {
        logger.warn("reengagement: last-session query failed", {
          studentId,
          error: err instanceof Error ? err.message : String(err),
        });
        return null;
      }),
  ]);

  // Paused-by-choice short-circuits everything else.
  const pauseUntilStr = prefs?.pauseUntil ?? null;
  if (pauseUntilStr) {
    const pauseUntilMs = new Date(pauseUntilStr).getTime();
    if (Number.isFinite(pauseUntilMs) && pauseUntilMs > Date.now()) {
      return {
        tier: "paused_by_choice",
        pausedUntil: pauseUntilStr,
      };
    }
  }

  if (!last?.completedAt) {
    return { tier: null, daysSinceLast: null };
  }

  const daysSinceLast = Math.floor(
    (Date.now() - last.completedAt.getTime()) / (24 * 60 * 60 * 1000),
  );

  if (daysSinceLast < GENTLE_FROM_DAYS) {
    return { tier: null, daysSinceLast };
  }

  if (daysSinceLast >= DORMANT_FROM_DAYS) {
    // Dormant tier — fire the Coach agent for personalized re-entry.
    // Pulls the last session's topic + wrong sub-concepts to give the
    // model real anchors. Failure degrades to a null line; the banner
    // shows static dormant copy in that case.
    const personalizedLine = await getDormantReentryLine(
      studentId,
      daysSinceLast,
      last.completedAt,
    );
    return {
      tier: "dormant",
      daysSinceLast,
      lastSessionAt: last.completedAt.toISOString(),
      personalizedLine,
    };
  }

  const tier: "gentle" | "paused" =
    daysSinceLast >= PAUSED_FROM_DAYS ? "paused" : "gentle";

  return {
    tier,
    daysSinceLast,
    lastSessionAt: last.completedAt.toISOString(),
  };
}

async function getDormantReentryLine(
  studentId: string,
  daysSinceLast: number,
  lastCompletedAt: Date,
): Promise<string | null> {
  // Find the actual session row to seed last topic + accuracy + wrong
  // subconcepts. Falls through to null if anything is missing — the
  // banner has static fallback copy.
  const session = await db.studySession
    .findFirst({
      where: { studentId, status: "COMPLETED", completedAt: lastCompletedAt },
      select: {
        courseId: true,
        topicName: true,
        questions: {
          where: { isCorrect: { not: null } },
          select: { isCorrect: true, sourceTopicName: true },
        },
      },
    })
    .catch(() => null);

  if (!session || session.questions.length === 0) return null;

  const total = session.questions.length;
  const correct = session.questions.filter((q) => q.isCorrect === true).length;
  const accuracyPct = Math.round((100 * correct) / total);

  const wrongSet = new Set<string>();
  for (const q of session.questions) {
    if (q.isCorrect === false && q.sourceTopicName) {
      wrongSet.add(q.sourceTopicName);
      if (wrongSet.size >= 3) break;
    }
  }

  const tone = await getStudentTone(studentId).catch(() => "WARM" as const);

  try {
    const result = await councilCall({
      agent: coachDormantReentryAgent,
      ctx: { studentId, courseId: session.courseId },
      input: {
        daysSinceLast,
        lastTopicName: session.topicName,
        wrongSubconcepts: Array.from(wrongSet),
        lastAccuracyPct: accuracyPct,
        tone,
      },
    });
    return result.output.line;
  } catch (err) {
    logger.warn("reengagement: dormant re-entry agent failed", {
      studentId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}
