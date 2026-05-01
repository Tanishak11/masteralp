/**
 * Phase 8 — KnowledgeState DB wrapper.
 *
 * Translates between the pure BKT math (`./bkt.ts`) and the
 * `KnowledgeState` / `CohortBKTParams` Prisma models. Hot-path callers
 * (the answer route via `mastery.ts`) use `updateKnowledgeState`; the
 * `get_knowledge_state` tool uses `readKnowledgeState` /
 * `bulkReadForCourse`.
 *
 * Cohort params are seeded *into the row* on first creation (then frozen
 * on it) so a later EM refit does not retroactively reshape a student's
 * already-walked trajectory. The nightly fit only changes `CohortBKTParams`,
 * which seeds *new* student-concept rows going forward.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  bktUpdate,
  COHORT_FIT_MIN_RESPONSES,
  DEFAULT_BKT_PARAMS,
  type BKTParams,
} from "./bkt";
import {
  clampPriorForBkt,
  readUniversalPriorForConcept,
} from "./universal-skill-graph";

export type KnowledgeStateView = {
  studentId: string;
  conceptId: string;
  courseId: string;
  pKnown: number;
  variance: number;
  pSlip: number;
  pGuess: number;
  pTransit: number;
  responseCount: number;
  lastUpdated: Date;
  /// Most-recent first, capped at the rolling-window length.
  history: HistoryEntry[];
};

export type HistoryEntry = {
  responseId: string | null;
  isCorrect: boolean;
  pBefore: number;
  pAfter: number;
  ts: string;
};

const HISTORY_WINDOW = 50;

// ─── Reads ──────────────────────────────────────────────────────────────────

export async function readKnowledgeState(
  studentId: string,
  conceptId: string,
): Promise<KnowledgeStateView | null> {
  const row = await db.knowledgeState.findUnique({
    where: { studentId_conceptId: { studentId, conceptId } },
  });
  return row ? toView(row) : null;
}

export async function bulkReadForCourse(
  studentId: string,
  courseId: string,
): Promise<KnowledgeStateView[]> {
  const rows = await db.knowledgeState.findMany({
    where: { studentId, courseId },
    orderBy: { pKnown: "asc" },
  });
  return rows.map(toView);
}

// ─── Update ────────────────────────────────────────────────────────────────

export type UpdateInput = {
  studentId: string;
  conceptId: string;
  courseId: string;
  isCorrect: boolean;
  responseId?: string | null;
  /// Optional override of the ts written into history (defaults to now).
  /// Lets the calibration eval drive a deterministic clock.
  at?: Date;
};

/**
 * Run a BKT step against the student's current posterior, persist the
 * new state, and return the updated view. Idempotent under the same
 * inputs only when `at` is held fixed.
 */
export async function updateKnowledgeState(
  input: UpdateInput,
): Promise<KnowledgeStateView> {
  const { studentId, conceptId, courseId, isCorrect, responseId, at } = input;
  const now = at ?? new Date();

  const existing = await db.knowledgeState.findUnique({
    where: { studentId_conceptId: { studentId, conceptId } },
  });

  let params: BKTParams;
  let priorPKnown: number;
  let history: HistoryEntry[];

  if (existing) {
    params = {
      pInit: 0,
      pSlip: existing.pSlip,
      pGuess: existing.pGuess,
      pTransit: existing.pTransit,
    };
    priorPKnown = existing.pKnown;
    history = (existing.history as HistoryEntry[] | null) ?? [];
  } else {
    // Phase 15 — universal-skill prior. If the student has an aggregated
    // pKnown for this concept's UniversalConcept (from prior courses),
    // use it as pInit instead of the cohort/default. Falls through
    // silently when no link / no rollup exists.
    const seed = await loadInitialParamsForStudent(
      studentId,
      courseId,
      conceptId,
    );
    params = seed.params;
    priorPKnown = seed.params.pInit;
    history = [];

    if (seed.source === "universal" && seed.universalConceptId) {
      void emitPriorAppliedEvent({
        studentId,
        courseId,
        conceptId,
        universalConceptId: seed.universalConceptId,
        pPriorApplied: seed.params.pInit,
        universalPKnown: seed.universalPKnown ?? seed.params.pInit,
        sourceConfidence: seed.sourceConfidence ?? 0,
      });
    }
  }

  const { pKnown, variance } = bktUpdate(priorPKnown, params, isCorrect);

  const entry: HistoryEntry = {
    responseId: responseId ?? null,
    isCorrect,
    pBefore: priorPKnown,
    pAfter: pKnown,
    ts: now.toISOString(),
  };
  const trimmed = [...history.slice(-(HISTORY_WINDOW - 1)), entry];

  const responseCount = (existing?.responseCount ?? 0) + 1;

  const row = await db.knowledgeState.upsert({
    where: { studentId_conceptId: { studentId, conceptId } },
    update: {
      pKnown,
      variance,
      responseCount,
      lastUpdated: now,
      history: JSON.parse(JSON.stringify(trimmed)),
    },
    create: {
      studentId,
      conceptId,
      courseId,
      pKnown,
      pSlip: params.pSlip,
      pGuess: params.pGuess,
      pTransit: params.pTransit,
      variance,
      responseCount,
      lastUpdated: now,
      history: JSON.parse(JSON.stringify(trimmed)),
    },
  });

  return toView(row);
}

// ─── Cohort param seeding ──────────────────────────────────────────────────

/**
 * Returns the params that should seed a *new* `KnowledgeState` row. Uses
 * the EM-fitted cohort params when their fitN crosses the calibration
 * floor; otherwise returns the conservative defaults. Either way, the
 * returned params are persisted onto the new row and frozen there.
 */
export async function loadCohortParamsOrDefault(
  courseId: string,
  conceptId: string,
): Promise<BKTParams> {
  const cohort = await db.cohortBKTParams.findUnique({
    where: { courseId_conceptId: { courseId, conceptId } },
  });
  if (cohort && cohort.fitN >= COHORT_FIT_MIN_RESPONSES) {
    return {
      pInit: cohort.pInit,
      pSlip: cohort.pSlip,
      pGuess: cohort.pGuess,
      pTransit: cohort.pTransit,
    };
  }
  return { ...DEFAULT_BKT_PARAMS };
}

// ─── Phase 15 — universal-skill prior seeding ──────────────────────────────

export type InitialParamsResult = {
  params: BKTParams;
  source: "universal" | "cohort" | "default";
  universalConceptId?: string;
  universalPKnown?: number;
  sourceConfidence?: number;
};

/**
 * Phase 15 — wrap `loadCohortParamsOrDefault` with the universal-skill
 * onboarding boost. If the student has a UniversalKnowledgeState rollup
 * for this concept's UniversalConcept (i.e. they mastered it in a prior
 * course), use the rollup pKnown — clamped to the BKT-safe band — as the
 * pInit. Otherwise fall back to cohort/default unchanged.
 *
 * Failure modes are silent: a missing universal link, a missing rollup,
 * or a DB error during the universal lookup all degrade to "use the
 * cohort/default seed". The lazy-on-first-attempt seeding contract is
 * preserved.
 */
export async function loadInitialParamsForStudent(
  studentId: string,
  courseId: string,
  conceptId: string,
): Promise<InitialParamsResult> {
  const cohort = await loadCohortParamsOrDefault(courseId, conceptId);
  const cohortSource: "cohort" | "default" =
    cohort.pInit === DEFAULT_BKT_PARAMS.pInit ? "default" : "cohort";

  let universal: Awaited<
    ReturnType<typeof readUniversalPriorForConcept>
  > = null;
  try {
    universal = await readUniversalPriorForConcept(studentId, conceptId);
  } catch (err) {
    logger.warn("loadInitialParamsForStudent: universal lookup failed", {
      studentId,
      conceptId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
  if (!universal) {
    return { params: cohort, source: cohortSource };
  }

  const pInit = clampPriorForBkt(universal.pKnown);
  return {
    params: { ...cohort, pInit },
    source: "universal",
    universalConceptId: universal.universalConceptId,
    universalPKnown: universal.pKnown,
    sourceConfidence: universal.confidence,
  };
}

/**
 * Fire a `UNIVERSAL_PRIOR_APPLIED` LearningEvent. Used as telemetry only —
 * /ops surfaces how often the boost actually applies in the wild and
 * with what magnitude. Best-effort; never blocks the BKT update.
 */
async function emitPriorAppliedEvent(args: {
  studentId: string;
  courseId: string;
  conceptId: string;
  universalConceptId: string;
  pPriorApplied: number;
  universalPKnown: number;
  sourceConfidence: number;
}): Promise<void> {
  try {
    await db.learningEvent.create({
      data: {
        type: "UNIVERSAL_PRIOR_APPLIED",
        userId: args.studentId,
        courseId: args.courseId,
        conceptId: args.conceptId,
        payload: {
          universalConceptId: args.universalConceptId,
          pPriorApplied: args.pPriorApplied,
          universalPKnown: args.universalPKnown,
          sourceConfidence: args.sourceConfidence,
        },
      },
    });
  } catch (err) {
    logger.warn("emitPriorAppliedEvent: failed", {
      studentId: args.studentId,
      conceptId: args.conceptId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Best-effort wrapper used by `mastery.ts:updateConceptMastery`. Failures
 * are logged but never propagated — a transient BKT-update miss must not
 * fail the answer write that just succeeded.
 */
export async function safeUpdateKnowledgeState(
  input: UpdateInput,
): Promise<KnowledgeStateView | null> {
  try {
    return await updateKnowledgeState(input);
  } catch (err) {
    logger.error("[bkt] updateKnowledgeState failed", {
      studentId: input.studentId,
      conceptId: input.conceptId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function toView(row: {
  studentId: string;
  conceptId: string;
  courseId: string;
  pKnown: number;
  variance: number;
  pSlip: number;
  pGuess: number;
  pTransit: number;
  responseCount: number;
  lastUpdated: Date;
  history: unknown;
}): KnowledgeStateView {
  return {
    studentId: row.studentId,
    conceptId: row.conceptId,
    courseId: row.courseId,
    pKnown: row.pKnown,
    variance: row.variance,
    pSlip: row.pSlip,
    pGuess: row.pGuess,
    pTransit: row.pTransit,
    responseCount: row.responseCount,
    lastUpdated: row.lastUpdated,
    history: Array.isArray(row.history) ? (row.history as HistoryEntry[]) : [],
  };
}
