import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getPreferences } from "@/lib/services/preferences";

/**
 * Stressful-week detector — Phase 24 (Pillar 10) P-stress/1.
 *
 * Plan §4.10: "Pre-stressful week (calendar shows 3 deadlines in 3
 * days) — Today proactively offers: 'Heavy week. Want me to plan
 * around it?' Tap → Strategist re-paces all sessions, never adds more."
 *
 * This service ships the *detection* + the calm card data. The
 * Strategist re-pacing action is a follow-on slice; for now the card
 * acknowledges + offers a static tip ("front-load reviews").
 *
 * Pause-aware: returns null when the student is paused via
 * /coach > settings (the pause promise overrides this nudge).
 */

const STRESSFUL_WINDOW_DAYS = 3;
const STRESSFUL_DEADLINE_THRESHOLD = 3;

export type StressfulDeadline = {
  keyDateId: string;
  title: string;
  type: string;
  date: string;
  courseTitle: string;
};

export type StressfulWeekStatus =
  | { hasStress: false }
  | {
      hasStress: true;
      windowDays: number;
      deadlines: StressfulDeadline[];
    };

export async function getStressfulWeekStatus(
  studentId: string,
  /**
   * Optional course filter. When set, the deadline lookup only
   * considers the student's enrollment in that course — used by the
   * course-scoped Today tab so the card never bleeds another course's
   * graded items into a course-specific page.
   */
  courseId?: string | null,
): Promise<StressfulWeekStatus> {
  // Pause guard — short-circuit before the heavier joins.
  const prefs = await getPreferences(studentId).catch(() => null);
  if (prefs?.pauseUntil) {
    const pauseMs = new Date(prefs.pauseUntil).getTime();
    if (Number.isFinite(pauseMs) && pauseMs > Date.now()) {
      return { hasStress: false };
    }
  }

  const enrollments = await db.enrollment
    .findMany({
      where: {
        studentId,
        ...(courseId ? { courseId } : {}),
      },
      select: {
        courseId: true,
        course: { select: { title: true } },
      },
    })
    .catch(() => []);
  if (enrollments.length === 0) return { hasStress: false };

  const titleByCourse = new Map(
    enrollments.map((e) => [e.courseId, e.course.title]),
  );

  const now = new Date();
  const windowEnd = new Date(
    now.getTime() + STRESSFUL_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  );

  // `isGraded` is the canonical filter for "this counts toward the
  // grade" — covers EXAM / MIDTERM / FINAL / PROJECT_DUE / ASSIGNMENT_DUE
  // without enumerating types each time.
  const dates = await db.syllabusKeyDate
    .findMany({
      where: {
        date: { gte: now, lte: windowEnd },
        isGraded: true,
        syllabus: {
          courseId: { in: enrollments.map((e) => e.courseId) },
        },
      },
      orderBy: { date: "asc" },
      select: {
        id: true,
        title: true,
        type: true,
        date: true,
        syllabus: { select: { courseId: true } },
      },
    })
    .catch((err) => {
      logger.warn("stressful-week: keyDate query failed", {
        studentId,
        error: err instanceof Error ? err.message : String(err),
      });
      return [];
    });

  if (dates.length < STRESSFUL_DEADLINE_THRESHOLD) {
    return { hasStress: false };
  }

  return {
    hasStress: true,
    windowDays: STRESSFUL_WINDOW_DAYS,
    deadlines: dates.map((d) => ({
      keyDateId: d.id,
      title: d.title,
      type: d.type,
      date: d.date.toISOString(),
      courseTitle: titleByCourse.get(d.syllabus.courseId) ?? "",
    })),
  };
}
