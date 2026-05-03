import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { ExamRunwayPhaseType } from "@/generated/prisma/client";

/**
 * Exam Runway service — Phase 20 (Pillar 6) P20/1.
 *
 * Detects upcoming exams in the 14-day runway window, lazily creates
 * an ExamRunway row per (student, exam), and computes the current
 * phase from days-until-exam.
 *
 * Plan §4.6 phase mapping:
 *   14-10 days → SURVEY
 *    9-5  days → DRILL
 *    4-2  days → MOCK
 *    1-0  days → CALM
 *
 * The DB row's `phase` field is updated when a new phase is reached;
 * after-the-exam runways are not surfaced (the card disappears once
 * days-until < 0).
 */

const RUNWAY_WINDOW_DAYS = 14;
const EXAM_TYPES = ["EXAM", "MIDTERM", "FINAL"] as const;

export type ActiveRunway = {
  runwayId: string;
  examKeyDateId: string;
  examTitle: string;
  examType: string;
  examDate: string;
  daysUntilExam: number;
  phase: ExamRunwayPhaseType;
  estimatedReadiness: number;
  courseId: string;
  courseTitle: string;
};

export async function getActiveRunwaysForStudent(
  studentId: string,
  /**
   * Optional course filter. When set, only the student's enrollment
   * in that course is considered — the course-scoped Today tab uses
   * this so an exam from a different course doesn't render.
   */
  courseId?: string | null,
): Promise<ActiveRunway[]> {
  const enrollments = await db.enrollment.findMany({
    where: {
      studentId,
      ...(courseId ? { courseId } : {}),
    },
    select: {
      courseId: true,
      course: { select: { title: true } },
    },
  });
  if (enrollments.length === 0) return [];

  const titleByCourse = new Map(
    enrollments.map((e) => [e.courseId, e.course.title]),
  );
  const courseIds = enrollments.map((e) => e.courseId);

  const now = new Date();
  const windowEnd = new Date(
    now.getTime() + RUNWAY_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  );

  const exams = await db.syllabusKeyDate
    .findMany({
      where: {
        date: { gte: now, lte: windowEnd },
        type: { in: [...EXAM_TYPES] },
        syllabus: { courseId: { in: courseIds } },
      },
      orderBy: { date: "asc" },
      select: {
        id: true,
        title: true,
        date: true,
        type: true,
        syllabus: { select: { courseId: true } },
      },
    })
    .catch(() => []);

  if (exams.length === 0) return [];

  // Best-effort: load existing ExamRunway rows for these exams in one go.
  const existing = await db.examRunway
    .findMany({
      where: {
        studentId,
        examKeyDateId: { in: exams.map((e) => e.id) },
      },
      select: {
        id: true,
        examKeyDateId: true,
        phase: true,
        estimatedReadiness: true,
      },
    })
    .catch(() => []);
  const existingByExam = new Map(
    existing.map((r) => [r.examKeyDateId, r]),
  );

  const out: ActiveRunway[] = [];
  for (const exam of exams) {
    const daysUntilExam = daysBetween(now, exam.date);
    const phase = phaseForDaysOut(daysUntilExam);

    let row = existingByExam.get(exam.id);
    if (!row) {
      // Lazy create
      try {
        const created = await db.examRunway.create({
          data: {
            studentId,
            examKeyDateId: exam.id,
            phase,
          },
          select: {
            id: true,
            examKeyDateId: true,
            phase: true,
            estimatedReadiness: true,
          },
        });
        row = created;
      } catch (err) {
        logger.warn("exam-runway: lazy create failed", {
          studentId,
          examKeyDateId: exam.id,
          error: err instanceof Error ? err.message : String(err),
        });
        continue;
      }
    } else if (row.phase !== phase) {
      // Phase advance — update existing row.
      try {
        await db.examRunway.update({
          where: { id: row.id },
          data: { phase },
        });
        row = { ...row, phase };
      } catch (err) {
        logger.warn("exam-runway: phase update failed", {
          runwayId: row.id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    out.push({
      runwayId: row.id,
      examKeyDateId: exam.id,
      examTitle: exam.title,
      examType: exam.type,
      examDate: exam.date.toISOString(),
      daysUntilExam,
      phase: row.phase,
      estimatedReadiness: row.estimatedReadiness,
      courseId: exam.syllabus.courseId,
      courseTitle: titleByCourse.get(exam.syllabus.courseId) ?? "",
    });
  }

  return out;
}

export function phaseForDaysOut(days: number): ExamRunwayPhaseType {
  if (days <= 1) return "CALM";
  if (days <= 4) return "MOCK";
  if (days <= 9) return "DRILL";
  return "SURVEY";
}

function daysBetween(now: Date, target: Date): number {
  const ms = target.getTime() - now.getTime();
  return Math.max(0, Math.ceil(ms / (24 * 60 * 60 * 1000)));
}

/**
 * Per-(student, exam) detail payload — Phase 20 (Pillar 6) P20/2.
 *
 * Powers /student/exam/[examKeyDateId]. Verifies enrollment, lazy-creates
 * the runway row when an exam is opened in-window for the first time,
 * and assembles the common substrate the four phase bodies share:
 *
 *  - SURVEY: read the concept list to spot weak spots
 *  - DRILL : drill the low-mastery concepts
 *  - MOCK  : "Generate paper" CTA (paper itself lands in P20/3)
 *  - CALM  : short-session list (lands in P20/4)
 *
 * Past exams (date < now) return `expired`; the card on /today already
 * filters them out, but a stale link must degrade gracefully.
 */

export type ExamConcept = {
  /** Null when the SyllabusKeyDateConcept row is UNLINKED (no Concept).
   *  We still surface the extracted name so the student sees what's on
   *  the exam — but mastery defaults to 0 since there's no node to score. */
  conceptId: string | null;
  name: string;
  masteryScore: number;
  /** MasteryLevel enum value; null when unlinked. */
  masteryLevel: string | null;
};

export type MockPaperStatus = {
  paperId: string;
  servedAt: string | null;
  completedAt: string | null;
  scoreOverall: number | null;
};

export type RunwayDetail = {
  runway: ActiveRunway;
  concepts: ExamConcept[];
  mockPaper: MockPaperStatus | null;
};

export type RunwayDetailResult =
  | { ok: true; detail: RunwayDetail }
  | { ok: false; reason: "not_found" | "not_enrolled" | "expired" };

export async function getRunwayDetail(
  studentId: string,
  examKeyDateId: string,
): Promise<RunwayDetailResult> {
  const exam = await db.syllabusKeyDate
    .findUnique({
      where: { id: examKeyDateId },
      select: {
        id: true,
        title: true,
        type: true,
        date: true,
        syllabus: {
          select: {
            courseId: true,
            course: { select: { title: true } },
          },
        },
      },
    })
    .catch(() => null);

  if (!exam) return { ok: false, reason: "not_found" };

  const enrollment = await db.enrollment
    .findUnique({
      where: {
        courseId_studentId: { courseId: exam.syllabus.courseId, studentId },
      },
      select: { courseId: true },
    })
    .catch(() => null);
  if (!enrollment) return { ok: false, reason: "not_enrolled" };

  const now = new Date();
  const daysUntilExam = daysBetween(now, exam.date);
  if (exam.date.getTime() < now.getTime()) {
    return { ok: false, reason: "expired" };
  }

  const phase = phaseForDaysOut(daysUntilExam);

  // Lazy create / phase-advance the runway row — same pattern as the
  // list endpoint, kept identical so a student arriving via direct URL
  // gets the same DB-side bookkeeping as one arriving via /today.
  let row = await db.examRunway
    .findUnique({
      where: {
        studentId_examKeyDateId: { studentId, examKeyDateId },
      },
      select: {
        id: true,
        phase: true,
        estimatedReadiness: true,
      },
    })
    .catch(() => null);

  if (!row) {
    try {
      const created = await db.examRunway.create({
        data: { studentId, examKeyDateId, phase },
        select: {
          id: true,
          phase: true,
          estimatedReadiness: true,
        },
      });
      row = created;
    } catch (err) {
      logger.warn("exam-runway: detail lazy-create failed", {
        studentId,
        examKeyDateId,
        error: err instanceof Error ? err.message : String(err),
      });
      return { ok: false, reason: "not_found" };
    }
  } else if (row.phase !== phase) {
    try {
      await db.examRunway.update({
        where: { id: row.id },
        data: { phase },
      });
      row = { ...row, phase };
    } catch (err) {
      logger.warn("exam-runway: detail phase-update failed", {
        runwayId: row.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const [conceptRows, masteryRows, paper] = await Promise.all([
    db.syllabusKeyDateConcept
      .findMany({
        where: { keyDateId: exam.id },
        select: {
          conceptId: true,
          extractedName: true,
          concept: { select: { id: true, name: true } },
        },
      })
      .catch(() => []),
    // Mastery overlay — pulled by courseId for this student. We filter
    // down to exam-tested concepts after we know which ids are linked.
    db.conceptMastery
      .findMany({
        where: { studentId, courseId: exam.syllabus.courseId },
        select: { conceptId: true, score: true, level: true },
      })
      .catch(() => []),
    db.mockExamPaper
      .findFirst({
        where: { studentId, examKeyDateId },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          servedAt: true,
          completedAt: true,
          scoreOverall: true,
        },
      })
      .catch(() => null),
  ]);

  const masteryByConcept = new Map(
    masteryRows.map((m) => [m.conceptId, { score: m.score, level: m.level }]),
  );

  const concepts: ExamConcept[] = conceptRows.map((r) => {
    const linkedId = r.conceptId;
    const m = linkedId ? masteryByConcept.get(linkedId) : undefined;
    return {
      conceptId: linkedId,
      name: r.concept?.name ?? r.extractedName,
      masteryScore: m?.score ?? 0,
      masteryLevel: m?.level ?? null,
    };
  });

  // Weakest first — the action surface for SURVEY/DRILL alike.
  concepts.sort((a, b) => {
    if (a.masteryScore !== b.masteryScore) {
      return a.masteryScore - b.masteryScore;
    }
    return a.name.localeCompare(b.name);
  });

  const detail: RunwayDetail = {
    runway: {
      runwayId: row.id,
      examKeyDateId: exam.id,
      examTitle: exam.title,
      examType: exam.type,
      examDate: exam.date.toISOString(),
      daysUntilExam,
      phase: row.phase,
      estimatedReadiness: row.estimatedReadiness,
      courseId: exam.syllabus.courseId,
      courseTitle: exam.syllabus.course.title,
    },
    concepts,
    mockPaper: paper
      ? {
          paperId: paper.id,
          servedAt: paper.servedAt?.toISOString() ?? null,
          completedAt: paper.completedAt?.toISOString() ?? null,
          scoreOverall: paper.scoreOverall,
        }
      : null,
  };

  return { ok: true, detail };
}
