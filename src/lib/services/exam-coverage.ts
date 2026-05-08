/**
 * Exam coverage helpers — Phase 10e.2 (Path 100×).
 *
 * Resolves "what's the next graded exam that covers concept X?" — used
 * by the Analysis Card's `connectsTo.examConcept` chip and (in later
 * phases) by the Exam Runway dashboard.
 *
 * No agent calls; pure SQL via Prisma. Wrapped in try/catch because
 * the syllabus tables may be empty for courses that haven't loaded a
 * syllabus yet — the helper returns null in that case rather than
 * throwing, so the caller's chip stays clean.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

export type NextExamForConcept = {
  examKeyDateId: string;
  examTitle: string;
  examDate: string; // ISO 8601
};

/**
 * Find the soonest upcoming graded exam that covers the given concept.
 *
 * "Graded exam" = SyllabusKeyDate.type ∈ { EXAM, MIDTERM, FINAL }.
 * "Upcoming" = date ≥ now.
 * "Covers concept X" = at least one SyllabusKeyDateConcept row joining
 * the key date to the concept (linked, not just an extractedName).
 *
 * Returns null when:
 * - The course has no syllabus yet
 * - No upcoming exam covers the concept
 * - The Prisma call throws (logged; treated as "no exam")
 */
export async function findNextExamForConcept(
  conceptId: string,
  courseId: string,
): Promise<NextExamForConcept | null> {
  if (!conceptId || !courseId) return null;

  try {
    const row = await db.syllabusKeyDate.findFirst({
      where: {
        type: { in: ["EXAM", "MIDTERM", "FINAL"] },
        date: { gte: new Date() },
        syllabus: { courseId },
        concepts: {
          some: { conceptId },
        },
      },
      orderBy: { date: "asc" },
      select: {
        id: true,
        title: true,
        date: true,
      },
    });

    if (!row) return null;

    return {
      examKeyDateId: row.id,
      examTitle: row.title,
      examDate: row.date.toISOString(),
    };
  } catch (err) {
    logger.warn("findNextExamForConcept: query failed (returning null)", {
      conceptId,
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}
