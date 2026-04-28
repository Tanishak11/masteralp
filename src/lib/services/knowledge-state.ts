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
    const seed = await loadCohortParamsOrDefault(courseId, conceptId);
    params = seed;
    priorPKnown = seed.pInit;
    history = [];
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
