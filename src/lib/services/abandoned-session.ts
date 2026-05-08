import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getPreferences } from "@/lib/services/preferences";

/**
 * Abandoned-session detector — Phase 24 (Pillar 10) P-resume/1.
 *
 * Plan §4.10:
 *   "Mid-session abandon — Next visit, Atlas opens to *the exact spot* —
 *    same question, same confidence slider state. Nothing lost."
 *
 * The full "auto-route on /today open" version is invasive; this slice
 * surfaces the abandoned session as a calm card with a "Pick up where
 * you left off" CTA. The student decides whether to resume.
 *
 * Detection rules:
 *   - status = ACTIVE, sessionVersion = 3
 *   - updatedAt at least 1 hour ago (not still in-flight)
 *   - updatedAt at most 7 days ago (older than a week feels stale)
 *
 * Pause-aware: returns null when the student is paused.
 */

const STALE_AFTER_MS = 60 * 60 * 1000; // 1 hour
const ABANDON_AFTER_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export type AbandonedSession =
  | { hasAbandoned: false }
  | {
      hasAbandoned: true;
      sessionId: string;
      courseId: string;
      courseTitle: string;
      topicName: string;
      lastTouchedAt: string;
      hoursSinceTouched: number;
    };

export async function getAbandonedSession(
  studentId: string,
  courseId?: string,
): Promise<AbandonedSession> {
  // Pause guard — short-circuit before the joins.
  const prefs = await getPreferences(studentId).catch(() => null);
  if (prefs?.pauseUntil) {
    const pauseMs = new Date(prefs.pauseUntil).getTime();
    if (Number.isFinite(pauseMs) && pauseMs > Date.now()) {
      return { hasAbandoned: false };
    }
  }

  const cutoffStale = new Date(Date.now() - STALE_AFTER_MS);
  const cutoffAbandon = new Date(Date.now() - ABANDON_AFTER_MS);

  const session = await db.studySession
    .findFirst({
      where: {
        studentId,
        // 2026-05 audit P0-6: course scope. On the course-specific
        // /student/courses/[courseId]/mastery-path/today, we must not
        // surface another course's abandoned session — that's how the
        // CS 47 page was showing "Managing Product Development" copy.
        ...(courseId ? { courseId } : {}),
        status: "ACTIVE",
        sessionVersion: 3,
        updatedAt: { lte: cutoffStale, gte: cutoffAbandon },
      },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        courseId: true,
        topicName: true,
        updatedAt: true,
      },
    })
    .catch((err) => {
      logger.warn("abandoned-session: query failed", {
        studentId,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    });

  if (!session) return { hasAbandoned: false };

  const course = await db.course
    .findUnique({
      where: { id: session.courseId },
      select: { title: true },
    })
    .catch(() => null);

  const hoursSinceTouched = Math.floor(
    (Date.now() - session.updatedAt.getTime()) / (60 * 60 * 1000),
  );

  return {
    hasAbandoned: true,
    sessionId: session.id,
    courseId: session.courseId,
    courseTitle: course?.title ?? "",
    topicName: session.topicName,
    lastTouchedAt: session.updatedAt.toISOString(),
    hoursSinceTouched,
  };
}
