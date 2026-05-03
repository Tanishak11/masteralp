import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getDirectorPlan } from "@/lib/agents/director/runner";
import { getPreferences } from "@/lib/services/preferences";

/** Pillar 10 cap — see lightSessionsUntil branch below. */
const LIGHT_SESSION_CAP_MINUTES = 8;

/**
 * GET /api/student/today-action — Phase 17 P17/2.
 *
 * Sources the "TODAY" action card on the new `/today` surface.
 * Picks the student's most recently active course (latest
 * StudySession across all enrollments), then surfaces that
 * course's path-plan hero action — exactly the same hero the
 * `/path` page would render. This keeps the Today action and the
 * Path action in sync (one source of truth).
 *
 * Returns:
 *   { hasAction: false }
 *     — no enrollments / cold start
 *
 *   {
 *     hasAction: true,
 *     courseId, courseName, pathHref,
 *     hero: { actionText, bodyText, estimatedMinutes, questionCount, ... }
 *   }
 *
 * The 3-candidate Tactician+Verifier+Coach ensemble (per plan §4.1)
 * is the next slice — this MVP just reads from the cached director
 * plan and surfaces it on Today.
 */
export async function GET(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  // Optional `?courseId=…` overrides the most-recently-touched-course
  // pick. Used by the course-scoped Today tab so the hero never lands
  // on a different course's action.
  const { searchParams } = new URL(req.url);
  const courseFilter = searchParams.get("courseId");

  // Phase 24 (Pillar 10) — pause guard. When the student set a pause
  // in /coach > settings, suppress the action hero entirely. The
  // ReengagementBanner at the top of /today already shows the
  // "Atlas is paused" message; rendering an action below it would
  // be duplicate signal AND defeat the pause's purpose. Skipping
  // here also avoids the (heavier) getDirectorPlan call below.
  const prefs = await getPreferences(userId).catch((err) => {
    logger.warn("/today-action: preferences read failed", {
      userId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  });
  if (prefs?.pauseUntil) {
    const pauseMs = new Date(prefs.pauseUntil).getTime();
    if (Number.isFinite(pauseMs) && pauseMs > Date.now()) {
      return NextResponse.json({ hasAction: false, paused: true });
    }
  }

  // When a courseId is supplied, use it directly. Otherwise pick the
  // most recently touched course (latest session beats latest
  // enrollment so a student returning after a week lands on whatever
  // they were last working on).
  let pickedCourseId: string | null = null;
  if (courseFilter) {
    pickedCourseId = courseFilter;
  } else {
    const lastSession = await db.studySession.findFirst({
      where: { studentId: userId },
      orderBy: { startedAt: "desc" },
      select: { courseId: true },
    });
    pickedCourseId = lastSession?.courseId ?? null;
    if (!pickedCourseId) {
      const enrollment = await db.enrollment.findFirst({
        where: { studentId: userId },
        orderBy: { enrolledAt: "desc" },
        select: { courseId: true },
      });
      pickedCourseId = enrollment?.courseId ?? null;
    }
  }

  if (!pickedCourseId) {
    return NextResponse.json({ hasAction: false });
  }

  const enrollment = await db.enrollment.findUnique({
    where: {
      courseId_studentId: { courseId: pickedCourseId, studentId: userId },
    },
    select: {
      courseId: true,
      course: { select: { title: true, universityId: true } },
    },
  });
  if (!enrollment) {
    return NextResponse.json({ hasAction: false });
  }

  try {
    const plan = await getDirectorPlan({
      studentId: userId,
      courseId: enrollment.courseId,
      universityId: enrollment.course.universityId,
    });

    const next = plan.payload?.bestNextAction;
    if (!next) {
      logger.warn("/today-action: plan.payload.bestNextAction is missing", {
        userId,
        courseId: pickedCourseId,
        payloadKeys: plan.payload ? Object.keys(plan.payload) : null,
      });
      return NextResponse.json({ hasAction: false });
    }

    // Pillar 10 — Strategist re-pacing. While `lightSessionsUntil` is
    // active, cap the surfaced session length so the student gets
    // shorter, more achievable reps during a stressful window. The
    // underlying Tactician choice (concept, kind) stays unchanged.
    let estimatedMinutes = next.estimatedMinutes;
    let lightenedFor: string | null = null;
    if (prefs?.lightSessionsUntil) {
      const ms = new Date(prefs.lightSessionsUntil).getTime();
      if (Number.isFinite(ms) && ms > Date.now()) {
        const capped = Math.min(estimatedMinutes, LIGHT_SESSION_CAP_MINUTES);
        if (capped < estimatedMinutes) {
          estimatedMinutes = capped;
          lightenedFor = prefs.lightSessionsUntil;
        }
      }
    }

    return NextResponse.json({
      hasAction: true,
      courseId: enrollment.courseId,
      courseName: enrollment.course.title,
      pathHref: `/student/courses/${enrollment.courseId}/mastery-path/path`,
      action: {
        kind: next.kind,
        title: next.title,
        summary: next.why?.summary ?? "",
        estimatedMinutes,
        confidencePct: next.why?.evidence?.confidencePct ?? null,
      },
      lightenedFor,
    });
  } catch (err) {
    logger.warn("/today-action: getDirectorPlan failed", {
      userId,
      courseId: pickedCourseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ hasAction: false });
  }
}
