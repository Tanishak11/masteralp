import { db } from "@/lib/db";
import { getCurrentWeek } from "@/lib/services/syllabus-context";
import type { SyllabusLessonKind, SyllabusKeyDateType } from "@/generated/prisma/client";

// ───────────────────────────────────────────────────────────────────────────
//  syllabus-week-overview.ts
//
//  Aggregator used by the week-first student class home (Phase 1) and the
//  professor syllabus-as-home (Phase 3). Replaces the 6+ parallel queries
//  the old /student/courses/[id] page was doing with a single pass that
//  bundles: the week metadata, its lessons (with material counts + linked
//  concept/topic ids), this-week deliverables, and — when a studentId is
//  passed — the student's mastery in the concepts the week actually covers.
//
//  Contract:
//    - Never writes.
//    - Returns null when the course has no published syllabus or the
//      requested week doesn't exist. Callers branch on null → fallback UI.
//    - `weekNumber: "current"` resolves via TZ-aware date math (reuses
//      `getCurrentWeek` so the computation stays one source of truth).
// ───────────────────────────────────────────────────────────────────────────

/** Phase A extra: one lesson reading as emitted by the parser. */
export interface WeekOverviewReading {
  source: string;
  chapters: string | null;
  pages: string | null;
  priority: "required" | "recommended" | "optional";
}

export interface WeekOverviewLesson {
  id: string;
  lessonNumber: number;
  globalLessonNumber: number | null;
  kind: SyllabusLessonKind;
  title: string;
  summary: string | null;
  scheduledAt: Date | null;
  durationMinutes: number | null;
  materialCount: number;
  /** Concept ids linked to this lesson (UNLINKED junctions excluded). */
  conceptIds: string[];
  /** Topic ids linked to this lesson (UNLINKED junctions excluded). */
  topicIds: string[];
  /** Phase A: parser-extracted readings, pulled from SyllabusLesson.metadata
   *  JSON. Empty array when absent. */
  readings: WeekOverviewReading[];
  /** Phase A: short learning-outcome phrases ("By end of lesson, student will…"). */
  learningOutcomes: string[];
}

export interface WeekOverviewDeliverable {
  id: string;
  type: SyllabusKeyDateType;
  title: string;
  description: string | null;
  date: Date;
  endDate: Date | null;
  isGraded: boolean;
  gradeWeight: number | null;
  weightDisplay: string | null;
  assessmentId: string | null;
  /** Phase A: which weeks this deliverable tests. E.g. `[1,2,3,4,5]` for
   *  "Midterm 1 covers Weeks 1–5". Empty array when not stated. */
  coverage: number[];
}

export interface WeekOverviewConceptScore {
  conceptId: string;
  name: string;
  score: number;
  level: string;
  hasMisconceptions: boolean;
  isUnstable: boolean;
}

export interface WeekOverviewTopicScore {
  topicId: string;
  name: string;
  score: number;
}

export interface WeekOverviewStudentMastery {
  conceptScores: WeekOverviewConceptScore[];
  topicScores: WeekOverviewTopicScore[];
  /** Quick summary for the hero spotlight: weakest 3 + 1 emerging strength. */
  topWeakConcepts: WeekOverviewConceptScore[];
  emergingStrengths: WeekOverviewConceptScore[];
}

export interface WeekOverview {
  /** Week metadata. */
  week: {
    id: string;
    weekNumber: number;
    startDate: Date;
    endDate: Date;
    title: string | null;
    theme: string | null;
    isBreak: boolean;
    notesMd: string | null;
  };
  /** Total weeks in the term — lets the UI render "Week 3 of 15". */
  totalWeeks: number;
  /** Days elapsed since startDate (0..6). Useful for "Thursday of week · 3 days left". */
  daysIntoWeek: number;
  lessons: WeekOverviewLesson[];
  /** Deliverables whose `date` falls inside this week's [startDate, endDate]. */
  deliverables: WeekOverviewDeliverable[];
  /** Present when `studentId` was passed. */
  studentMastery: WeekOverviewStudentMastery | null;
}

export interface GetWeekOverviewOptions {
  /** When passed, mastery scores are loaded and attached. Pass undefined for
   *  anonymous/professor reads. */
  studentId?: string;
  /** Professor aggregate view (Phase 3). Not implemented in Phase 1 — passing
   *  it currently returns the student-view shape minus `studentMastery`. The
   *  Phase 3 extension will add `professorView` to the return object. */
  professorView?: boolean;
  /** Override "now" for testing. */
  now?: Date;
}

/**
 * One-shot loader for everything a week page needs.
 *
 * - Returns null when the course has no syllabus, the syllabus isn't
 *   published, the term hasn't started / has ended (when weekNumber="current"),
 *   or the requested explicit weekNumber doesn't exist.
 * - Callers MUST treat null as "render fallback UI" and never throw.
 */
export async function getWeekOverview(
  courseId: string,
  weekNumber: number | "current",
  opts: GetWeekOverviewOptions = {}
): Promise<WeekOverview | null> {
  const now = opts.now ?? new Date();

  // 1. Load syllabus + ordered weeks. Doing this up front gives us
  //    `totalWeeks` cheaply and lets `getCurrentWeek` consume the same rows.
  const syllabus = await db.syllabus.findUnique({
    where: { courseId },
    include: {
      weeks: { orderBy: { weekNumber: "asc" } },
    },
  });

  if (!syllabus || !syllabus.isPublished) return null;

  // 2. Resolve which week we're rendering.
  let targetWeek = null as typeof syllabus.weeks[number] | null;
  if (weekNumber === "current") {
    const current = getCurrentWeek(syllabus, syllabus.weeks, now);
    if (!current.weekId) return null; // before-term / after-term / gap
    targetWeek = syllabus.weeks.find((w) => w.id === current.weekId) ?? null;
  } else {
    targetWeek = syllabus.weeks.find((w) => w.weekNumber === weekNumber) ?? null;
  }
  if (!targetWeek) return null;

  // 3. Load this week's lessons + deliverables in parallel. The lesson query
  //    also pulls material count + linked concept/topic ids via nested
  //    counts and findMany on junctions — cheaper than full materials rows
  //    and plenty for the agenda UI.
  const [lessonsRaw, deliverablesRaw] = await Promise.all([
    db.syllabusLesson.findMany({
      where: { weekId: targetWeek.id },
      orderBy: [{ scheduledAt: "asc" }, { lessonNumber: "asc" }],
      select: {
        id: true,
        lessonNumber: true,
        globalLessonNumber: true,
        kind: true,
        title: true,
        summary: true,
        scheduledAt: true,
        durationMinutes: true,
        metadata: true, // Phase A: readings + learningOutcomes + prerequisiteConcepts
        _count: { select: { materials: true } },
        concepts: {
          where: { conceptId: { not: null } },
          select: { conceptId: true },
        },
        topics: {
          where: { topicId: { not: null } },
          select: { topicId: true },
        },
      },
    }),
    db.syllabusKeyDate.findMany({
      where: {
        syllabusId: syllabus.id,
        date: { gte: targetWeek.startDate, lte: targetWeek.endDate },
      },
      orderBy: { date: "asc" },
      select: {
        id: true,
        type: true,
        title: true,
        description: true,
        date: true,
        endDate: true,
        isGraded: true,
        gradeWeight: true,
        weightDisplay: true,
        assessmentId: true,
        coverage: true, // Phase A: which weeks this deliverable tests
      },
    }),
  ]);

  const lessons: WeekOverviewLesson[] = lessonsRaw.map((l) => {
    // Phase A metadata is a loose JSON blob; extract the parts we expose
    // to the UI defensively so a malformed row can't crash the render.
    const meta = (l.metadata && typeof l.metadata === "object" ? l.metadata : {}) as Record<string, unknown>;
    const readings = Array.isArray(meta.readings)
      ? (meta.readings as unknown[])
          .map((r) => {
            if (!r || typeof r !== "object") return null;
            const rr = r as Record<string, unknown>;
            if (typeof rr.source !== "string" || rr.source.length === 0) return null;
            return {
              source: rr.source,
              chapters: typeof rr.chapters === "string" ? rr.chapters : null,
              pages: typeof rr.pages === "string" ? rr.pages : null,
              priority: (rr.priority === "recommended" || rr.priority === "optional"
                ? rr.priority
                : "required") as WeekOverviewReading["priority"],
            };
          })
          .filter((r): r is WeekOverviewReading => r !== null)
      : [];
    const learningOutcomes = Array.isArray(meta.learningOutcomes)
      ? (meta.learningOutcomes as unknown[]).filter((s): s is string => typeof s === "string")
      : [];
    return {
      id: l.id,
      lessonNumber: l.lessonNumber,
      globalLessonNumber: l.globalLessonNumber,
      kind: l.kind,
      title: l.title,
      summary: l.summary,
      scheduledAt: l.scheduledAt,
      durationMinutes: l.durationMinutes,
      materialCount: l._count.materials,
      conceptIds: l.concepts.map((c) => c.conceptId!).filter(Boolean),
      topicIds: l.topics.map((t) => t.topicId!).filter(Boolean),
      readings,
      learningOutcomes,
    };
  });

  const deliverables: WeekOverviewDeliverable[] = deliverablesRaw.map((k) => {
    // coverage is a JSON array of week numbers. Defensively coerce.
    const coverage = Array.isArray(k.coverage)
      ? (k.coverage as unknown[]).filter((n): n is number => typeof n === "number" && Number.isInteger(n))
      : [];
    return {
      id: k.id,
      type: k.type,
      title: k.title,
      description: k.description,
      date: k.date,
      endDate: k.endDate,
      isGraded: k.isGraded,
      gradeWeight: k.gradeWeight,
      weightDisplay: k.weightDisplay,
      assessmentId: k.assessmentId,
      coverage,
    };
  });

  // 4. Student mastery — only when studentId was passed. Pulls scores for
  //    concept/topic ids the week actually covers (union across all
  //    lessons) so we don't ship the whole course's mastery over the wire.
  let studentMastery: WeekOverviewStudentMastery | null = null;
  if (opts.studentId) {
    const weekConceptIds = new Set<string>();
    const weekTopicIds = new Set<string>();
    for (const l of lessons) {
      l.conceptIds.forEach((c) => weekConceptIds.add(c));
      l.topicIds.forEach((t) => weekTopicIds.add(t));
    }
    if (weekConceptIds.size > 0 || weekTopicIds.size > 0) {
      const [cmRows, tmRows] = await Promise.all([
        weekConceptIds.size > 0
          ? db.conceptMastery.findMany({
              where: {
                studentId: opts.studentId,
                courseId,
                conceptId: { in: Array.from(weekConceptIds) },
              },
              include: { concept: { select: { name: true } } },
            })
          : Promise.resolve([]),
        weekTopicIds.size > 0
          ? db.topicMastery.findMany({
              where: {
                studentId: opts.studentId,
                courseId,
                topicId: { in: Array.from(weekTopicIds) },
              },
              include: { topic: { select: { name: true } } },
            })
          : Promise.resolve([]),
      ]);

      const conceptScores: WeekOverviewConceptScore[] = cmRows.map((m) => ({
        conceptId: m.conceptId,
        name: m.concept.name,
        score: m.score,
        level: m.level,
        hasMisconceptions: m.hasMisconceptions,
        isUnstable: m.isUnstable,
      }));
      const topicScores: WeekOverviewTopicScore[] = tmRows.map((t) => ({
        topicId: t.topicId,
        name: t.topic.name,
        score: t.score,
      }));

      // Rank for the hero spotlight: weakest 3, plus up to 1 strength that's
      // climbing (score >= 65 but not yet MASTERED). Emerging strengths give
      // the student a dose of progress-reinforcement on an otherwise-weak page.
      const sortedWeak = [...conceptScores]
        .filter((c) => c.level !== "MASTERED")
        .sort((a, b) => a.score - b.score);
      const topWeakConcepts = sortedWeak.slice(0, 3);
      const emergingStrengths = conceptScores
        .filter((c) => c.score >= 65 && c.level !== "MASTERED")
        .sort((a, b) => b.score - a.score)
        .slice(0, 1);

      studentMastery = {
        conceptScores,
        topicScores,
        topWeakConcepts,
        emergingStrengths,
      };
    } else {
      studentMastery = {
        conceptScores: [],
        topicScores: [],
        topWeakConcepts: [],
        emergingStrengths: [],
      };
    }
  }

  // 5. Days into the current week (0..6). Clamp at 0 to handle edge cases
  //    where a viewer lands on an explicit past/future week.
  const daysIntoWeek = Math.max(
    0,
    Math.min(
      6,
      Math.floor(
        (now.getTime() - targetWeek.startDate.getTime()) / (24 * 60 * 60 * 1000)
      )
    )
  );

  return {
    week: {
      id: targetWeek.id,
      weekNumber: targetWeek.weekNumber,
      startDate: targetWeek.startDate,
      endDate: targetWeek.endDate,
      title: targetWeek.title,
      theme: targetWeek.theme,
      isBreak: targetWeek.isBreak,
      notesMd: targetWeek.notesMd,
    },
    totalWeeks: syllabus.weeks.length,
    daysIntoWeek,
    lessons,
    deliverables,
    studentMastery,
  };
}

/** Convenience for callers who want just the shape of the term for a
 *  course (total weeks, start/end). Used by the professor timeline and
 *  any pre/post-term states. */
export async function getSyllabusShape(courseId: string): Promise<{
  totalWeeks: number;
  termStartDate: Date;
  termEndDate: Date;
  isPublished: boolean;
  weekStartsOn: number;
} | null> {
  const syllabus = await db.syllabus.findUnique({
    where: { courseId },
    select: {
      isPublished: true,
      termStartDate: true,
      termEndDate: true,
      weekStartsOn: true,
      _count: { select: { weeks: true } },
    },
  });
  if (!syllabus) return null;
  return {
    totalWeeks: syllabus._count.weeks,
    termStartDate: syllabus.termStartDate,
    termEndDate: syllabus.termEndDate,
    isPublished: syllabus.isPublished,
    weekStartsOn: syllabus.weekStartsOn,
  };
}
