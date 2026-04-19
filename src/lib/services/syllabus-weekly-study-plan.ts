import { db } from "@/lib/db";
import {
  getSyllabusCurrentWeekContext,
  getCurrentWeek,
} from "@/lib/services/syllabus-context";
import { env } from "@/lib/env";

// ───────────────────────────────────────────────────────────────────────────
//  syllabus-weekly-study-plan.ts
//
//  Phase 2 of the week-first redesign: shape the Mastery Path by the
//  syllabus. Given a (studentId, courseId), compute:
//    - The week ribbon (past/current/future/break for each week)
//    - Current + next week metadata
//    - A partition of the student's open StudyMission ids into 4 buckets:
//        onDeck         → mission targets a concept in THIS week
//        catchingUp     → mission targets a weak concept from an EARLIER week
//        lookingAhead   → mission targets a concept in NEXT week
//        other          → everything else (no week link, or a different path)
//
//  The aggregator is pure read-only and doesn't invoke the LLM. It's
//  intended to feed a client that already loads the classic SmartStudyView
//  (the existing useStudyPlan hook) — we just classify the missions the
//  client already has.
//
//  Returns weeklyActive=false when: syllabus feature disabled, no published
//  syllabus, or the term isn't active. Caller then renders the classic
//  layout — no surprises.
// ───────────────────────────────────────────────────────────────────────────

export type MissionBucket = "onDeck" | "catchingUp" | "lookingAhead" | "other";

export interface WeekRibbonItem {
  weekNumber: number;
  state: "past" | "current" | "future" | "break";
  title: string | null;
}

export interface WeeklyStudyView {
  weeklyActive: boolean;
  currentWeek: {
    number: number;
    title: string | null;
    theme: string | null;
    startDate: string;
    endDate: string;
    isBreak: boolean;
  } | null;
  nextWeek: {
    number: number;
    title: string | null;
    theme: string | null;
    /** Human-readable concept names linked to next week's lessons. */
    previewConcepts: string[];
  } | null;
  totalWeeks: number;
  ribbon: WeekRibbonItem[];
  /** Mission-id partition. Missions the client doesn't know about (e.g.
   *  mastered ones filtered out of SmartPlan) simply don't appear here. */
  partition: Record<MissionBucket, string[]>;
  /** Debug signal — exposed to help the UI explain "why no partition". */
  inactiveReason: string | null;
}

export interface GetWeeklyStudyViewOptions {
  now?: Date;
}

export async function getWeeklyStudyView(
  studentId: string,
  courseId: string,
  opts: GetWeeklyStudyViewOptions = {}
): Promise<WeeklyStudyView> {
  const now = opts.now ?? new Date();

  // Hard bail when the feature isn't on — no queries at all.
  if (env.SYLLABUS_FEATURE !== "on") {
    return emptyView("feature_disabled");
  }

  const ctx = await getSyllabusCurrentWeekContext(courseId, now);
  if (!ctx.isActive || ctx.currentWeekNumber == null) {
    return emptyView(ctx.reason);
  }

  // Load the full week list once — used for the ribbon, for next-week
  // preview, and to determine "earlier" weeks for catching-up logic.
  const syllabus = await db.syllabus.findUnique({
    where: { courseId },
    select: {
      weeks: {
        orderBy: { weekNumber: "asc" },
        select: {
          id: true,
          weekNumber: true,
          startDate: true,
          endDate: true,
          title: true,
          theme: true,
          isBreak: true,
        },
      },
    },
  });
  if (!syllabus) return emptyView("no_syllabus");

  const weeks = syllabus.weeks;
  const currentWeekNumber = ctx.currentWeekNumber;
  const currentWeek = weeks.find((w) => w.weekNumber === currentWeekNumber);
  if (!currentWeek) return emptyView("current_week_missing");

  const nextWeek =
    weeks.find((w) => w.weekNumber === currentWeekNumber + 1) ?? null;

  // Load the student's open missions in one go. We include MastermissionId
  // + conceptId + topicId + status. Missions that are COMPLETED or
  // abandoned aren't interesting for bucketing; the UI already hides them.
  const missions = await db.studyMission.findMany({
    where: {
      plan: { studentId, courseId },
      status: { in: ["PENDING", "IN_PROGRESS"] },
    },
    select: {
      id: true,
      conceptId: true,
      topicId: true,
    },
  });

  // Load next-week concept ids + names for the "Looking ahead" preview.
  // Separate from currentWeek logic because ctx only carries ids for the
  // current week (intentional — keeps that hot path cheap).
  const nextWeekConceptIds = new Set<string>();
  const nextWeekTopicIds = new Set<string>();
  let previewConcepts: string[] = [];
  if (nextWeek) {
    const [nextConceptLinks, nextTopicLinks] = await Promise.all([
      db.syllabusLessonConcept.findMany({
        where: { lesson: { weekId: nextWeek.id }, conceptId: { not: null } },
        select: { conceptId: true, concept: { select: { name: true } } },
      }),
      db.syllabusLessonTopic.findMany({
        where: { lesson: { weekId: nextWeek.id }, topicId: { not: null } },
        select: { topicId: true },
      }),
    ]);
    for (const l of nextConceptLinks) {
      if (l.conceptId) {
        nextWeekConceptIds.add(l.conceptId);
        if (l.concept?.name) previewConcepts.push(l.concept.name);
      }
    }
    for (const l of nextTopicLinks) if (l.topicId) nextWeekTopicIds.add(l.topicId);
    // Dedupe + cap the preview label list.
    previewConcepts = Array.from(new Set(previewConcepts)).slice(0, 6);
  }

  // Earlier-week concepts/topics (for the "Catching up" signal). We walk
  // every prior week's lessons and union their linked concept/topic ids.
  // This is unavoidable unless we add a denormalized column — Phase B.
  const earlierWeekIds = weeks
    .filter((w) => w.weekNumber < currentWeekNumber && !w.isBreak)
    .map((w) => w.id);
  const earlierConceptIds = new Set<string>();
  const earlierTopicIds = new Set<string>();
  if (earlierWeekIds.length > 0) {
    const [earlyConceptLinks, earlyTopicLinks] = await Promise.all([
      db.syllabusLessonConcept.findMany({
        where: {
          lesson: { weekId: { in: earlierWeekIds } },
          conceptId: { not: null },
        },
        select: { conceptId: true },
      }),
      db.syllabusLessonTopic.findMany({
        where: {
          lesson: { weekId: { in: earlierWeekIds } },
          topicId: { not: null },
        },
        select: { topicId: true },
      }),
    ]);
    for (const l of earlyConceptLinks) if (l.conceptId) earlierConceptIds.add(l.conceptId);
    for (const l of earlyTopicLinks) if (l.topicId) earlierTopicIds.add(l.topicId);
  }

  // Partition each open mission.
  //
  // A concept/topic can legitimately belong to both current + earlier
  // weeks (e.g. "Recursion" taught in Week 2 and revisited in Week 5).
  // Priority: onDeck > lookingAhead > catchingUp > other. The current
  // week wins when a mission's concept overlaps multiple slots because
  // that matches the mental model: "you're seeing this mission now; it
  // connects to what you're doing now."
  const onDeck: string[] = [];
  const catchingUp: string[] = [];
  const lookingAhead: string[] = [];
  const other: string[] = [];

  for (const m of missions) {
    const c = m.conceptId ?? undefined;
    const t = m.topicId ?? undefined;
    const inCurrent =
      (c != null && ctx.currentWeekConceptIds.has(c)) ||
      (t != null && ctx.currentWeekTopicIds.has(t));
    const inNext =
      (c != null && nextWeekConceptIds.has(c)) ||
      (t != null && nextWeekTopicIds.has(t));
    const inEarlier =
      (c != null && earlierConceptIds.has(c)) ||
      (t != null && earlierTopicIds.has(t));

    if (inCurrent) onDeck.push(m.id);
    else if (inNext) lookingAhead.push(m.id);
    else if (inEarlier) catchingUp.push(m.id);
    else other.push(m.id);
  }

  const ribbon: WeekRibbonItem[] = weeks.map((w) => ({
    weekNumber: w.weekNumber,
    state: w.isBreak
      ? "break"
      : w.weekNumber < currentWeekNumber
        ? "past"
        : w.weekNumber === currentWeekNumber
          ? "current"
          : "future",
    title: w.title,
  }));

  return {
    weeklyActive: true,
    currentWeek: {
      number: currentWeek.weekNumber,
      title: currentWeek.title,
      theme: currentWeek.theme,
      startDate: currentWeek.startDate.toISOString(),
      endDate: currentWeek.endDate.toISOString(),
      isBreak: currentWeek.isBreak,
    },
    nextWeek: nextWeek
      ? {
          number: nextWeek.weekNumber,
          title: nextWeek.title,
          theme: nextWeek.theme,
          previewConcepts,
        }
      : null,
    totalWeeks: weeks.length,
    ribbon,
    partition: { onDeck, catchingUp, lookingAhead, other },
    inactiveReason: null,
  };
}

function emptyView(reason: string): WeeklyStudyView {
  return {
    weeklyActive: false,
    currentWeek: null,
    nextWeek: null,
    totalWeeks: 0,
    ribbon: [],
    partition: { onDeck: [], catchingUp: [], lookingAhead: [], other: [] },
    inactiveReason: reason,
  };
}

// Re-export for route handlers that want to check pre-term / break state
// without constructing their own call.
export { getCurrentWeek };
