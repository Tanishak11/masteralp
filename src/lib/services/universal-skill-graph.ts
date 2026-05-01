/**
 * Phase 15 — Universal Skill Graph: rollup service.
 *
 * Pure functions + thin DB wrappers. No agent calls, no LLM. Mirrors the
 * shape of `src/lib/services/cohort/aggregations.ts` (Phase 13): the
 * pure-function bits (`recencyWeight`, `rollupPKnown`) are unit-testable
 * by the smoke eval; the persistence wrappers
 * (`recomputeUniversalRollupsForStudent`, `recomputeAllUniversalRollups`,
 * `readUniversalPriorForConcept`, `deriveOnboardingPriors`) are exercised
 * by the cron + the BKT seed-prior hook.
 *
 * The rollup formula:
 *   weight_i      = mappingConfidence_i × recencyWeight(daysSinceUpdate_i)
 *   pKnown_total  = sum(pKnown_i × weight_i) / sum(weight_i)
 *   recencyDays   = min(daysSinceUpdate_i)
 * with `recencyWeight(d) = 0.5 ^ (d / 30)` — half-life ~30 days. A
 * KnowledgeState last touched 30 days ago contributes half-weight; 60
 * days ago, quarter-weight. This makes the rollup naturally biased
 * toward the student's *current* understanding without ever fully
 * forgetting old evidence.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  AUTO_LINK_THRESHOLD,
  type ContributingRow,
  type OnboardingPrior,
  type UniversalRollup,
} from "@/lib/types/universal-skill";

// Half-life of the recency-decay kernel, in days.
const RECENCY_HALF_LIFE_DAYS = 30;

// Hard caps on the seeded prior. We never push pInit below 0.1 (a
// "definitely doesn't know" floor would bias BKT into ignoring early
// correct answers as guesses) or above 0.85 (an over-confident prior
// would suppress remediation when the universal rollup is wrong about a
// nuance specific to this course).
const PRIOR_FLOOR = 0.1;
const PRIOR_CEILING = 0.85;

// ─── Pure helpers (unit-testable; smoke-eval target) ────────────────────

/**
 * Exponential recency decay with a 30-day half-life.
 *   recencyWeight(0)   = 1.0
 *   recencyWeight(30)  = 0.5
 *   recencyWeight(60)  = 0.25
 *   recencyWeight(180) ≈ 0.0156
 */
export function recencyWeight(daysSinceUpdate: number): number {
  if (daysSinceUpdate <= 0) return 1;
  return Math.pow(0.5, daysSinceUpdate / RECENCY_HALF_LIFE_DAYS);
}

/**
 * Confidence-and-recency-weighted average across per-course KS rows
 * that link to one universal concept.
 *
 * Edge cases:
 *   - Empty rows ⇒ pKnown=0, recencyDays=Infinity, evidence=[].
 *   - All-zero weights (e.g. all rows infinitely stale) ⇒ same as empty.
 */
export function rollupPKnown(rows: ContributingRow[]): UniversalRollup {
  if (rows.length === 0) {
    return { pKnown: 0, recencyDays: Infinity, evidence: [] };
  }
  const weights = rows.map(
    (r) => r.mappingConfidence * recencyWeight(r.daysSinceUpdate),
  );
  const totalW = weights.reduce((a, b) => a + b, 0);
  if (totalW === 0) {
    return { pKnown: 0, recencyDays: Infinity, evidence: [] };
  }
  const pKnown =
    rows.reduce((acc, r, i) => acc + r.pKnown * weights[i], 0) / totalW;
  const recencyDays = Math.min(...rows.map((r) => r.daysSinceUpdate));
  return {
    pKnown,
    recencyDays,
    evidence: rows.map((r, i) => ({ ...r, weight: weights[i] / totalW })),
  };
}

/**
 * Cap a universal-derived pKnown into the BKT-safe band [0.1, 0.85].
 * Exposed for the smoke eval; called inline from `deriveOnboardingPriors`
 * and `readUniversalPriorForConcept`.
 */
export function clampPriorForBkt(pKnown: number): number {
  return Math.max(PRIOR_FLOOR, Math.min(PRIOR_CEILING, pKnown));
}

// ─── DB wrappers ────────────────────────────────────────────────────────

interface RollupSummary {
  studentId: string;
  rollupsWritten: number;
  rollupsDeleted: number;
}

/**
 * Recompute and persist universal rollups for one student. Walks every
 * UniversalConcept the student has at least one contributing
 * KnowledgeState for, computes the rollup, and upserts. Concepts that
 * lose all contributions (e.g. enrollment dropped) get their
 * UniversalKnowledgeState row deleted.
 *
 * Filters out borderline links (`mappingConfidence < AUTO_LINK_THRESHOLD`
 * AND `source !== 'professor-confirmed'`) so unreviewed weak links don't
 * pollute the rollup.
 */
export async function recomputeUniversalRollupsForStudent(
  studentId: string,
  now: Date = new Date(),
): Promise<RollupSummary> {
  // One indexed query: pull every (KnowledgeState → Concept → Link)
  // triple for this student, with the universalConceptId attached.
  const rows = await db.knowledgeState.findMany({
    where: {
      studentId,
      concept: {
        universalLink: {
          OR: [
            { mappingConfidence: { gte: AUTO_LINK_THRESHOLD } },
            { source: "professor-confirmed" },
          ],
        },
      },
    },
    select: {
      conceptId: true,
      courseId: true,
      pKnown: true,
      lastUpdated: true,
      concept: {
        select: {
          universalLink: {
            select: {
              universalConceptId: true,
              mappingConfidence: true,
            },
          },
        },
      },
    },
  });

  // Group by universalConceptId.
  const grouped = new Map<string, ContributingRow[]>();
  for (const r of rows) {
    const link = r.concept.universalLink;
    if (!link) continue;
    const days = Math.max(
      0,
      Math.floor((now.getTime() - r.lastUpdated.getTime()) / (24 * 60 * 60 * 1000)),
    );
    const arr = grouped.get(link.universalConceptId) ?? [];
    arr.push({
      conceptId: r.conceptId,
      courseId: r.courseId,
      pKnown: r.pKnown,
      daysSinceUpdate: days,
      mappingConfidence: link.mappingConfidence,
    });
    grouped.set(link.universalConceptId, arr);
  }

  const existingRows = await db.universalKnowledgeState.findMany({
    where: { studentId },
    select: { universalConceptId: true },
  });
  const existing = new Set(existingRows.map((r) => r.universalConceptId));

  let rollupsWritten = 0;
  for (const [universalConceptId, contribs] of grouped) {
    const rollup = rollupPKnown(contribs);
    await db.universalKnowledgeState.upsert({
      where: {
        studentId_universalConceptId: { studentId, universalConceptId },
      },
      create: {
        studentId,
        universalConceptId,
        pKnown: rollup.pKnown,
        recencyDays: Number.isFinite(rollup.recencyDays)
          ? rollup.recencyDays
          : 9999,
        evidence: rollup.evidence as unknown as object,
      },
      update: {
        pKnown: rollup.pKnown,
        recencyDays: Number.isFinite(rollup.recencyDays)
          ? rollup.recencyDays
          : 9999,
        evidence: rollup.evidence as unknown as object,
      },
    });
    rollupsWritten++;
    existing.delete(universalConceptId);
  }

  let rollupsDeleted = 0;
  if (existing.size > 0) {
    const result = await db.universalKnowledgeState.deleteMany({
      where: {
        studentId,
        universalConceptId: { in: Array.from(existing) },
      },
    });
    rollupsDeleted = result.count;
  }

  return { studentId, rollupsWritten, rollupsDeleted };
}

/**
 * Recompute rollups for every student that has at least one
 * contributing KnowledgeState. Called by the daily cron.
 */
export async function recomputeAllUniversalRollups(
  now: Date = new Date(),
): Promise<{
  studentsProcessed: number;
  rollupsWritten: number;
  rollupsDeleted: number;
}> {
  const distinctStudents = await db.knowledgeState.findMany({
    where: {
      concept: {
        universalLink: {
          OR: [
            { mappingConfidence: { gte: AUTO_LINK_THRESHOLD } },
            { source: "professor-confirmed" },
          ],
        },
      },
    },
    select: { studentId: true },
    distinct: ["studentId"],
  });

  let studentsProcessed = 0;
  let rollupsWritten = 0;
  let rollupsDeleted = 0;
  for (const { studentId } of distinctStudents) {
    try {
      const summary = await recomputeUniversalRollupsForStudent(studentId, now);
      studentsProcessed++;
      rollupsWritten += summary.rollupsWritten;
      rollupsDeleted += summary.rollupsDeleted;
    } catch (err) {
      logger.warn("recomputeAllUniversalRollups: per-student failure", {
        studentId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return { studentsProcessed, rollupsWritten, rollupsDeleted };
}

/**
 * Look up the universal-derived prior for a single (student, concept).
 * Used by the BKT seed path on first-attempt KnowledgeState creation.
 *
 * Returns null when:
 *   - The Concept has no UniversalConceptLink yet, OR
 *   - The link is borderline (not auto-linked and not professor-confirmed), OR
 *   - The student has no UniversalKnowledgeState row for that universal yet
 *     (i.e. they've never touched this universal in any prior course).
 *
 * Returns the rollup pKnown + the link's confidence otherwise. The
 * caller is responsible for clamping into the BKT-safe band.
 */
export async function readUniversalPriorForConcept(
  studentId: string,
  conceptId: string,
): Promise<{
  pKnown: number;
  confidence: number;
  universalConceptId: string;
} | null> {
  const link = await db.universalConceptLink.findUnique({
    where: { conceptId },
    select: {
      universalConceptId: true,
      mappingConfidence: true,
      source: true,
    },
  });
  if (!link) return null;
  // Only trust auto-linked OR professor-confirmed entries — borderline
  // (in-review-queue) links must not warp the BKT seed.
  if (
    link.mappingConfidence < AUTO_LINK_THRESHOLD &&
    link.source !== "professor-confirmed"
  ) {
    return null;
  }
  const state = await db.universalKnowledgeState.findUnique({
    where: {
      studentId_universalConceptId: {
        studentId,
        universalConceptId: link.universalConceptId,
      },
    },
    select: { pKnown: true },
  });
  if (!state) return null;
  return {
    pKnown: state.pKnown,
    confidence: link.mappingConfidence,
    universalConceptId: link.universalConceptId,
  };
}

/**
 * Onboarding-boost helper: for a student joining a course, walk every
 * Concept in the course and derive what the seed prior should be.
 *
 * Returns one entry per Concept; the caller chooses how to apply
 * (e.g. lazy-on-first-attempt vs eager bulk-seed). V1 doesn't bulk-seed;
 * this exists so the /ops dashboard can show "what would be applied"
 * and the smoke eval can exercise the integration.
 */
export async function deriveOnboardingPriors(
  studentId: string,
  courseId: string,
): Promise<OnboardingPrior[]> {
  const concepts = await db.concept.findMany({
    where: { courseId },
    select: {
      id: true,
      universalLink: {
        select: {
          universalConceptId: true,
          mappingConfidence: true,
          source: true,
        },
      },
    },
  });
  if (concepts.length === 0) return [];

  const universalIds = concepts
    .map((c) => c.universalLink?.universalConceptId)
    .filter((x): x is string => Boolean(x));

  const states = universalIds.length
    ? await db.universalKnowledgeState.findMany({
        where: {
          studentId,
          universalConceptId: { in: universalIds },
        },
        select: { universalConceptId: true, pKnown: true },
      })
    : [];
  const stateMap = new Map(states.map((s) => [s.universalConceptId, s.pKnown]));

  return concepts.map<OnboardingPrior>((c) => {
    const link = c.universalLink;
    if (
      !link ||
      (link.mappingConfidence < AUTO_LINK_THRESHOLD &&
        link.source !== "professor-confirmed")
    ) {
      return { conceptId: c.id, pPrior: PRIOR_FLOOR, source: "default" };
    }
    const universalPKnown = stateMap.get(link.universalConceptId);
    if (universalPKnown === undefined) {
      return { conceptId: c.id, pPrior: PRIOR_FLOOR, source: "default" };
    }
    return {
      conceptId: c.id,
      pPrior: clampPriorForBkt(universalPKnown),
      source: "universal",
      sourceConfidence: link.mappingConfidence,
      universalConceptId: link.universalConceptId,
      universalPKnown,
    };
  });
}
