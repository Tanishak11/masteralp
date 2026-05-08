/**
 * upcoming-class — read the next scheduled class meeting for a course.
 *
 * Returns the next `SyllabusLesson` with `scheduledAt > now`, with the
 * topic-name strings the parser extracted (whether or not those names
 * were ever resolved to a real `Concept` row), the lesson's directly
 * linked materials (when any), and a relative-day label for the hero.
 *
 * Cold-start use: when the Tactician has no mastery signal for a
 * brand-new student, the Path hero anchors to "next class on {title} —
 * {whenLabel}" instead of the generic "skim Week 1" fallback.
 *
 * HOLIDAY-kind lessons are filtered out (a holiday isn't a class to
 * prep for). Every other `SyllabusLessonKind` is treated as a real
 * upcoming class.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

export type UpcomingClass = {
  lessonId: string;
  weekNumber: number | null;
  /** SyllabusLessonKind — LECTURE | DISCUSSION | LAB | RECITATION | EXAM | REVIEW | OTHER. */
  kind: string;
  title: string;
  scheduledAt: Date;
  /** "Today" | "Tomorrow" | "Wed" | "Mon, May 11" */
  whenLabel: string;
  durationMinutes: number | null;
  /** Topic-name strings the parser extracted from the syllabus, even
   *  when no `Concept` row was ever linked. The Tactician sees these as
   *  free-text hints for what the lesson is about. */
  topicNames: string[];
  /** Concept ids linked to this lesson — `linkSource != UNLINKED`. May
   *  be empty when the syllabus parser surfaced extracted names but no
   *  linker has resolved them yet (current state for CS 47). */
  conceptIds: string[];
  /** Materials directly linked to this lesson via `Material.syllabusLessonId`
   *  AND ready for student use (processed + studentUse=true). */
  materials: Array<{
    id: string;
    title: string;
    materialType: string;
    estimatedStudyMins: number | null;
  }>;
  /** Suggested prep duration. Sum of materials' `estimatedStudyMins`,
   *  clamped to [5, 30]. Defaults to 10 when no material study mins exist. */
  estimatedPrepMinutes: number;
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DEFAULT_PREP_MINUTES = 10;
const MIN_PREP_MINUTES = 5;
const MAX_PREP_MINUTES = 30;

/**
 * Read the next upcoming class for a course (skipping HOLIDAY lessons).
 * Returns null when no published syllabus exists, no future lessons,
 * or on read error (logged, never thrown).
 */
export async function getUpcomingClass(
  courseId: string,
  now: Date = new Date(),
): Promise<UpcomingClass | null> {
  try {
    const lesson = await db.syllabusLesson.findFirst({
      where: {
        syllabus: { courseId },
        scheduledAt: { gt: now },
        kind: { not: "HOLIDAY" },
      },
      orderBy: { scheduledAt: "asc" },
      select: {
        id: true,
        kind: true,
        title: true,
        scheduledAt: true,
        durationMinutes: true,
        week: { select: { weekNumber: true } },
        concepts: {
          select: {
            conceptId: true,
            extractedName: true,
            linkSource: true,
          },
        },
        topics: {
          select: {
            topicId: true,
            extractedName: true,
            linkSource: true,
          },
        },
        materials: {
          where: { processingStatus: "READY", studentUse: true },
          select: {
            id: true,
            title: true,
            materialType: true,
            estimatedStudyMins: true,
          },
          take: 5,
        },
      },
    });

    if (!lesson) return null;
    // The query filters `scheduledAt: { gt: now }` so a row coming back here
    // must have a non-null scheduledAt — narrow for the type-checker.
    if (!lesson.scheduledAt) return null;

    const topicNames = uniqueNonEmpty([
      ...lesson.concepts.map((c) => c.extractedName),
      ...lesson.topics.map((t) => t.extractedName),
    ]);
    const conceptIds = uniqueNonEmpty(
      lesson.concepts.map((c) => c.conceptId).filter((id): id is string => !!id),
    );

    const materialsStudyMins = lesson.materials
      .map((m) => m.estimatedStudyMins ?? 0)
      .reduce((a, b) => a + b, 0);
    const estimatedPrepMinutes = clamp(
      materialsStudyMins > 0 ? materialsStudyMins : DEFAULT_PREP_MINUTES,
      MIN_PREP_MINUTES,
      MAX_PREP_MINUTES,
    );

    return {
      lessonId: lesson.id,
      weekNumber: lesson.week?.weekNumber ?? null,
      kind: lesson.kind,
      title: lesson.title,
      scheduledAt: lesson.scheduledAt,
      whenLabel: relativeDayLabel(lesson.scheduledAt, now),
      durationMinutes: lesson.durationMinutes,
      topicNames,
      conceptIds,
      materials: lesson.materials.map((m) => ({
        id: m.id,
        title: m.title,
        materialType: m.materialType,
        estimatedStudyMins: m.estimatedStudyMins,
      })),
      estimatedPrepMinutes,
    };
  } catch (err) {
    logger.warn("upcoming-class: read failed", {
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

function uniqueNonEmpty(strs: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of strs) {
    if (!s) continue;
    const trimmed = s.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function clamp(n: number, min: number, max: number): number {
  if (n < min) return min;
  if (n > max) return max;
  return Math.round(n);
}

/** "Today" / "Tomorrow" / "Wed" / "Mon, May 11" — mirrors the helper in
 *  path-view-model.ts so the hero and the Tactician input agree. */
function relativeDayLabel(d: Date, now: Date): string {
  const today = startOfDayUTC(now);
  const target = startOfDayUTC(d);
  const diffDays = Math.round(
    (target.getTime() - today.getTime()) / MS_PER_DAY,
  );
  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "Tomorrow";
  if (diffDays < 7) {
    return d.toLocaleDateString(undefined, { weekday: "short" });
  }
  if (diffDays < 14) return "Next week";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function startOfDayUTC(d: Date): Date {
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
}
