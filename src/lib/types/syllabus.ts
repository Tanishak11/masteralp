import type {
  SyllabusLessonKind,
  SyllabusKeyDateType,
  LinkSource,
} from "@/generated/prisma/client";

// ───────────────────────────────────────────────────────────────────────────
//  types/syllabus.ts
//
//  Shared DTOs for the syllabus parse → link → materialize pipeline.
//  The LLM emits `ParsedSyllabus` (raw, all strings). The linker resolves
//  extracted entity names against the course taxonomy and returns a
//  `LinkedSyllabus` (same shape + resolved FK ids + linkSource). The
//  materializer writes that into the database.
// ───────────────────────────────────────────────────────────────────────────

/** Raw LLM output for one lesson inside a week. Dates as ISO strings. */
export interface ParsedLesson {
  lessonNumber: number;
  globalLessonNumber: number | null;
  kind: SyllabusLessonKind;
  title: string;
  summary: string | null;
  scheduledAt: string | null;
  durationMinutes: number | null;
  topics: string[];
  concepts: string[];
  objectives: string[];
}

export interface ParsedWeek {
  weekNumber: number;
  startDate: string | null;
  endDate: string | null;
  title: string | null;
  theme: string | null;
  isBreak: boolean;
  lessons: ParsedLesson[];
}

export interface RubricCriterion {
  criterion: string;
  weight: number | null;       // 0..1 share of the deliverable's rubric
  description: string | null;
  maxPoints: number | null;
}

export interface ParsedKeyDate {
  type: SyllabusKeyDateType;
  title: string;
  description: string | null;
  date: string;
  endDate: string | null;
  // Graded-deliverable extensions — all optional, null when not stated.
  gradeWeight: number | null;
  weightDisplay: string | null;
  specText: string | null;
  rubricCriteria: RubricCriterion[] | null;
  skills: string[];
  partnerMode: string | null;
  estimatedHours: number | null;
}

export interface ParsedGradeCategory {
  category: string;      // e.g. "Midterms"
  weight: number;        // 0..1
  notes: string | null;
}

export interface ParsedSyllabus {
  termStartDate: string | null;
  termEndDate: string | null;
  title: string | null;
  weeks: ParsedWeek[];
  keyDates: ParsedKeyDate[];
  /** Course-level grade breakdown table when the syllabus lists weights by
   *  category (e.g. "Midterms 40%, Final 20%, Quizzes 10%, Projects 30%").
   *  Null when no such table is present in the source. */
  gradeBreakdown: ParsedGradeCategory[] | null;
  /** Model's self-reported confidence that the output captures the syllabus. */
  confidence: number;
  /** Free-form warnings the model emits (e.g. "Dates ambiguous — inferred from week numbers"). */
  warnings: string[];
}

/** Resolved entity ref: either a concrete course entity id + provenance or an
 *  UNLINKED sentinel when no match was found. `extractedName` is always kept
 *  so the professor-review UI can render the raw string. */
export interface LinkedEntityRef {
  extractedName: string;
  /** Null when linkSource === "UNLINKED". */
  id: string | null;
  linkSource: LinkSource;
  linkConfidence: number | null;
}

export interface LinkedLesson extends Omit<ParsedLesson, "topics" | "concepts" | "objectives"> {
  topics: LinkedEntityRef[];
  concepts: LinkedEntityRef[];
  objectives: LinkedEntityRef[];
}

export interface LinkedWeek extends Omit<ParsedWeek, "lessons"> {
  lessons: LinkedLesson[];
}

/** A keydate after linking: the skills free-text list has been resolved
 *  against course Topic/Concept taxonomy. Scalar fields are unchanged. */
export interface LinkedKeyDate extends Omit<ParsedKeyDate, "skills"> {
  /** Skills that matched a course Topic row. */
  topics: LinkedEntityRef[];
  /** Skills that matched a course Concept row. */
  concepts: LinkedEntityRef[];
}

export interface LinkedSyllabus extends Omit<ParsedSyllabus, "weeks" | "keyDates"> {
  weeks: LinkedWeek[];
  keyDates: LinkedKeyDate[];
}

/** Validation warnings emitted by the linker/normaliser before persisting. */
export interface SyllabusMaterializationWarning {
  code:
    | "empty_weeks"
    | "week_dates_swapped"
    | "weeks_overlapping"
    | "lesson_outside_week"
    | "unlinked_entity_high_rate"
    | "lesson_without_scheduled_date";
  message: string;
}
