import { db } from "@/lib/db";

/**
 * Compute time-to-master and exam-relevance for a batch of concepts. These two
 * metrics are part of the "hybrid" data origin agreed for Mastery Path V2:
 * mastery%, timeToMasterMin, and examRelevancePct are computed from real data;
 * confidencePct, gradeImpactPct, and reasonRecommended are agent-emitted (see
 * pathPlannerOutputSchema).
 *
 * Both helpers return a `Map` keyed by conceptId so the view-model can do a
 * single bulk lookup rather than per-concept queries.
 */

export type Estimated<T> = {
  value: T;
  /// True when the value was derived from a fallback rather than authoritative
  /// source data. The UI uses this to show "≈" or a tooltip.
  estimated: boolean;
};

const FALLBACK_MIN_PER_PCT_GAP = 0.15; // → 15 minutes for a fully unmastered concept
const RELEVANT_KEY_DATE_TYPES = ["EXAM", "MIDTERM", "FINAL", "ASSIGNMENT_DUE", "PROJECT_DUE"] as const;

/**
 * Sum estimatedMinutes across the student's pending+in-progress missions for
 * each concept. Missions without an estimate are skipped. When no missions
 * exist for a concept, fall back to a mastery-driven estimate (15 minutes for
 * a fully unmastered concept; scaled by remaining mastery gap).
 *
 * Returns ceil'd integers; never returns 0 (a concept always needs at least 1
 * minute, otherwise the UI looks broken).
 */
export async function computeTimeToMasterMap(
  conceptIds: readonly string[],
  studentId: string,
  courseId: string,
  masteryByConceptId: ReadonlyMap<string, number>,
): Promise<Map<string, Estimated<number>>> {
  const result = new Map<string, Estimated<number>>();
  if (conceptIds.length === 0) return result;

  const missions = await db.studyMission.findMany({
    where: {
      plan: { studentId, courseId },
      conceptId: { in: [...conceptIds] },
      status: { in: ["PENDING", "IN_PROGRESS"] },
      estimatedMinutes: { not: null },
    },
    select: { conceptId: true, estimatedMinutes: true },
  });

  const sumByConcept = new Map<string, number>();
  for (const m of missions) {
    if (!m.conceptId || m.estimatedMinutes == null) continue;
    sumByConcept.set(m.conceptId, (sumByConcept.get(m.conceptId) ?? 0) + m.estimatedMinutes);
  }

  for (const id of conceptIds) {
    const real = sumByConcept.get(id);
    if (real != null && real > 0) {
      result.set(id, { value: Math.ceil(real), estimated: false });
      continue;
    }
    const mastery = masteryByConceptId.get(id) ?? 0;
    const gap = Math.max(0, 100 - mastery);
    const fallback = Math.max(1, Math.ceil(gap * FALLBACK_MIN_PER_PCT_GAP));
    result.set(id, { value: fallback, estimated: true });
  }

  return result;
}

/**
 * For each concept, sum the gradeWeight of every syllabus key date that
 * references it (exams, midterms, finals, assignment/project due dates). The
 * sum is multiplied by 100 and capped at 100 so the UI can render it as a
 * percentage. Concepts with no syllabus link return 0 (estimated=true).
 *
 * `gradeWeight` is a 0-1 fraction in the schema; null weights are treated as
 * 0.05 (a small placeholder so the UI shows *something* rather than "0%
 * relevance" for un-weighted assignments).
 */
export async function computeExamRelevanceMap(
  conceptIds: readonly string[],
  courseId: string,
): Promise<Map<string, Estimated<number>>> {
  const result = new Map<string, Estimated<number>>();
  if (conceptIds.length === 0) return result;

  const links = await db.syllabusKeyDateConcept.findMany({
    where: {
      conceptId: { in: [...conceptIds] },
      keyDate: {
        syllabus: { courseId },
        type: { in: [...RELEVANT_KEY_DATE_TYPES] },
      },
    },
    select: {
      conceptId: true,
      keyDate: { select: { gradeWeight: true } },
    },
  });

  const sumByConcept = new Map<string, number>();
  const sawLinkByConcept = new Set<string>();
  for (const link of links) {
    if (!link.conceptId) continue;
    sawLinkByConcept.add(link.conceptId);
    const w = link.keyDate.gradeWeight ?? 0.05;
    sumByConcept.set(link.conceptId, (sumByConcept.get(link.conceptId) ?? 0) + w);
  }

  for (const id of conceptIds) {
    if (!sawLinkByConcept.has(id)) {
      result.set(id, { value: 0, estimated: true });
      continue;
    }
    const sum = sumByConcept.get(id) ?? 0;
    const pct = Math.min(100, Math.round(sum * 100));
    result.set(id, { value: pct, estimated: false });
  }

  return result;
}
