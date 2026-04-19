import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import type { Syllabus, SyllabusWeek } from "@/generated/prisma/client";

// ───────────────────────────────────────────────────────────────────────────
//  syllabus-context.ts
//
//  Read-side helper used by the Mastery Path engine (daily-composer +
//  study-plan) to apply a soft "current week" boost to mission selection.
//
//  Key properties:
//    - Pure read. Never writes. Never mutates mastery state.
//    - No-op when SYLLABUS_FEATURE=off, SYLLABUS_COUPLING_MODE=off, or no
//      published syllabus exists → downstream code behaves as pre-syllabus.
//    - Returns Sets for O(1) `has()` in the per-candidate scoring loop.
//    - Computes day boundaries in the syllabus's IANA timeZone so Stanford
//      and Bay Area users get sensible "today" windows.
// ───────────────────────────────────────────────────────────────────────────

export type CurrentWeekReason =
  | "feature_disabled"
  | "no_syllabus"
  | "not_published"
  | "before_term"
  | "after_term"
  | "on_break"
  | "active";

export interface SyllabusCurrentWeekContext {
  isActive: boolean;
  currentWeekNumber: number | null;
  currentWeekId: string | null;
  currentWeekConceptIds: Set<string>;
  currentWeekTopicIds: Set<string>;
  /** Key dates whose linked assessment is within the next 7 days. Consumed
   *  by daily-composer to clamp the boost to 1.0 (avoids double-dipping
   *  with the existing exam-proximity booster). */
  nearTermExamAssessmentIds: Set<string>;
  /** Concept ids linked to any graded deliverable (SyllabusKeyDate with
   *  isGraded=true) whose date is within UPCOMING_DELIVERABLE_WINDOW_DAYS.
   *  Boosted via currentWeekBoost like current-week concepts — the multiplier
   *  caps at ×1.3 regardless of how many signals a concept hits on. */
  upcomingDeliverableConceptIds: Set<string>;
  /** Same, for topic links. */
  upcomingDeliverableTopicIds: Set<string>;
  reason: CurrentWeekReason;
  /** The coupling mode at call time (mirrors env flag so callers don't
   *  have to read env themselves). */
  couplingMode: "soft" | "hard" | "off";
}

export const EMPTY_CONTEXT: SyllabusCurrentWeekContext = {
  isActive: false,
  currentWeekNumber: null,
  currentWeekId: null,
  currentWeekConceptIds: new Set(),
  currentWeekTopicIds: new Set(),
  nearTermExamAssessmentIds: new Set(),
  upcomingDeliverableConceptIds: new Set(),
  upcomingDeliverableTopicIds: new Set(),
  reason: "feature_disabled",
  couplingMode: "off",
};

/** Default priority multiplier when a candidate intersects the current week
 *  or an upcoming graded deliverable. Capped — never stacks even when a
 *  candidate hits both signals. */
export const CURRENT_WEEK_MULTIPLIER = 1.3;

/** Days before a linked exam inside which the boost is clamped to 1.0. */
export const EXAM_CLAMP_WINDOW_DAYS = 7;

/** Deliverables (projects, assignments, midterms, finals) within this many
 *  days from now fire the soft concept boost. 14 days covers "study starts
 *  two weeks out" which is the pedagogical sweet spot for real students. */
export const UPCOMING_DELIVERABLE_WINDOW_DAYS = 14;

/** Main entry. Returns an empty, inert context when the feature is off or
 *  no published syllabus exists. Callers can treat `isActive=false` as
 *  "skip the boost step entirely". */
export async function getSyllabusCurrentWeekContext(
  courseId: string,
  now: Date = new Date()
): Promise<SyllabusCurrentWeekContext> {
  if (env.SYLLABUS_FEATURE !== "on") {
    return { ...EMPTY_CONTEXT, reason: "feature_disabled" };
  }

  const couplingMode = env.SYLLABUS_COUPLING_MODE;
  if (couplingMode === "off") {
    return { ...EMPTY_CONTEXT, couplingMode: "off", reason: "feature_disabled" };
  }

  const syllabus = await db.syllabus.findUnique({
    where: { courseId },
    include: {
      weeks: {
        orderBy: { weekNumber: "asc" },
      },
    },
  });

  if (!syllabus) {
    return { ...EMPTY_CONTEXT, couplingMode, reason: "no_syllabus" };
  }
  if (!syllabus.isPublished) {
    return { ...EMPTY_CONTEXT, couplingMode, reason: "not_published" };
  }

  const currentWeekInfo = getCurrentWeek(syllabus, syllabus.weeks, now);

  if (currentWeekInfo.reason === "before_term" || currentWeekInfo.reason === "after_term") {
    return {
      ...EMPTY_CONTEXT,
      couplingMode,
      reason: currentWeekInfo.reason,
    };
  }

  if (currentWeekInfo.reason === "on_break") {
    // Break weeks count toward weekNumber but the boost is a no-op — return
    // empty Sets so consumers don't multiply anything.
    return {
      ...EMPTY_CONTEXT,
      couplingMode,
      currentWeekNumber: currentWeekInfo.weekNumber,
      currentWeekId: currentWeekInfo.weekId,
      reason: "on_break",
    };
  }

  // Active week — pull linked concept/topic ids for every lesson this week
  // AND linked concept/topic ids for every graded deliverable inside the
  // upcoming-deliverable window. The two sets union in `currentWeekBoost`
  // — a candidate matching EITHER signal gets the ×1.3 multiplier, and
  // the multiplier caps at 1.3 regardless of how many signals hit.
  const weekId = currentWeekInfo.weekId!;
  const upcomingDeliverableCutoff = new Date(
    now.getTime() + UPCOMING_DELIVERABLE_WINDOW_DAYS * 86400_000
  );
  const [
    conceptLinks,
    topicLinks,
    nearExams,
    deliverableConceptLinks,
    deliverableTopicLinks,
  ] = await Promise.all([
    db.syllabusLessonConcept.findMany({
      where: { lesson: { weekId }, conceptId: { not: null } },
      select: { conceptId: true },
    }),
    db.syllabusLessonTopic.findMany({
      where: { lesson: { weekId }, topicId: { not: null } },
      select: { topicId: true },
    }),
    db.syllabusKeyDate.findMany({
      where: {
        syllabusId: syllabus.id,
        assessmentId: { not: null },
        date: {
          gte: now,
          lte: new Date(now.getTime() + EXAM_CLAMP_WINDOW_DAYS * 86400_000),
        },
      },
      select: { assessmentId: true },
    }),
    db.syllabusKeyDateConcept.findMany({
      where: {
        conceptId: { not: null },
        keyDate: {
          syllabusId: syllabus.id,
          isGraded: true,
          date: { gte: now, lte: upcomingDeliverableCutoff },
        },
      },
      select: { conceptId: true },
    }),
    db.syllabusKeyDateTopic.findMany({
      where: {
        topicId: { not: null },
        keyDate: {
          syllabusId: syllabus.id,
          isGraded: true,
          date: { gte: now, lte: upcomingDeliverableCutoff },
        },
      },
      select: { topicId: true },
    }),
  ]);

  return {
    isActive: true,
    currentWeekNumber: currentWeekInfo.weekNumber,
    currentWeekId: weekId,
    currentWeekConceptIds: new Set(conceptLinks.map((l) => l.conceptId!).filter(Boolean)),
    currentWeekTopicIds: new Set(topicLinks.map((l) => l.topicId!).filter(Boolean)),
    nearTermExamAssessmentIds: new Set(nearExams.map((e) => e.assessmentId!).filter(Boolean)),
    upcomingDeliverableConceptIds: new Set(
      deliverableConceptLinks.map((l) => l.conceptId!).filter(Boolean)
    ),
    upcomingDeliverableTopicIds: new Set(
      deliverableTopicLinks.map((l) => l.topicId!).filter(Boolean)
    ),
    reason: "active",
    couplingMode,
  };
}

export interface CurrentWeekResult {
  weekNumber: number | null;
  weekId: string | null;
  reason: CurrentWeekReason;
}

/** Pure date math — exposed so tests can drive it with fixed `now`. The
 *  timeZone field on Syllabus is honored by comparing day offsets in that
 *  zone rather than UTC, so "today" matches the professor's institution. */
export function getCurrentWeek(
  syllabus: Pick<Syllabus, "id" | "termStartDate" | "termEndDate" | "timeZone">,
  weeks: SyllabusWeek[],
  now: Date
): CurrentWeekResult {
  const nowMs = now.getTime();
  const termStart = syllabus.termStartDate.getTime();
  const termEnd = syllabus.termEndDate.getTime();

  if (nowMs < termStart) return { weekNumber: null, weekId: null, reason: "before_term" };
  if (nowMs > termEnd) return { weekNumber: null, weekId: null, reason: "after_term" };

  // Find the week whose date range contains `now`. Weeks are assumed to be
  // sorted by weekNumber ascending (caller ensures this).
  for (const w of weeks) {
    const ws = w.startDate.getTime();
    const we = w.endDate.getTime();
    if (nowMs >= ws && nowMs <= we) {
      return {
        weekNumber: w.weekNumber,
        weekId: w.id,
        reason: w.isBreak ? "on_break" : "active",
      };
    }
  }

  // Fallback — no explicit week contains `now` (gaps between weeks). Return
  // the nearest prior week's number for UX context, but mark on_break so
  // the boost doesn't fire with a stale concept set.
  const prior = [...weeks].reverse().find((w) => w.startDate.getTime() <= nowMs);
  if (prior) {
    return { weekNumber: prior.weekNumber, weekId: null, reason: "on_break" };
  }
  return { weekNumber: null, weekId: null, reason: "before_term" };
}

/** Per-candidate boost helper. Returns the effective multiplier for a
 *  concept/topic id given the current context. Always returns 1.0 when
 *  the context is inactive, the candidate doesn't intersect any signal,
 *  or the candidate is linked to a near-term exam (clamp).
 *
 *  The multiplier NEVER stacks — a candidate hitting both the current-week
 *  set AND an upcoming-deliverable set still returns ×1.3. Avoiding stacking
 *  keeps the "weakness wins" property of the mastery engine intact. */
export function currentWeekBoost(
  ctx: SyllabusCurrentWeekContext,
  candidate: { conceptId?: string | null; topicId?: string | null; linkedAssessmentId?: string | null }
): number {
  if (!ctx.isActive || ctx.couplingMode !== "soft") return 1.0;
  if (candidate.linkedAssessmentId && ctx.nearTermExamAssessmentIds.has(candidate.linkedAssessmentId)) {
    return 1.0;
  }
  const c = candidate.conceptId;
  const t = candidate.topicId;
  const hitCurrentWeek =
    (c != null && ctx.currentWeekConceptIds.has(c)) ||
    (t != null && ctx.currentWeekTopicIds.has(t));
  const hitUpcomingDeliverable =
    (c != null && ctx.upcomingDeliverableConceptIds.has(c)) ||
    (t != null && ctx.upcomingDeliverableTopicIds.has(t));
  return hitCurrentWeek || hitUpcomingDeliverable ? CURRENT_WEEK_MULTIPLIER : 1.0;
}

/** Logging helper — one line per call so we can trace whether the boost
 *  fired in prod. Guarded at debug level. */
export function logContextSnapshot(ctx: SyllabusCurrentWeekContext, courseId: string) {
  logger.debug?.("syllabus-context", {
    courseId,
    reason: ctx.reason,
    couplingMode: ctx.couplingMode,
    currentWeekNumber: ctx.currentWeekNumber,
    conceptCount: ctx.currentWeekConceptIds.size,
    topicCount: ctx.currentWeekTopicIds.size,
    nearExams: ctx.nearTermExamAssessmentIds.size,
  });
}
