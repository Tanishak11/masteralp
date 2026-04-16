/**
 * forgetting-risk.ts
 *
 * FSRS-inspired spaced repetition engine.
 *
 * Computes per-concept forgetting risk using exponential decay with
 * adaptive stability. Stability grows when the student retrieves
 * successfully and collapses on failure. This drives the entire
 * Mastery Path: daily mission composition, warm-up selection,
 * review scheduling, and the Memory Radar visualization.
 *
 * Core formula:
 *   retention(t) = e^(-t / S)
 *
 * Where t = hours since last successful retrieval, S = stability
 * (memory half-life in hours).
 *
 * Stability update (FSRS-4.5 inspired):
 *   On success: S_new = S_old * (1 + a * D^b * e^(-c * S_old))
 *   On failure: S_new = S_old * FAILURE_FRACTION
 */

import { db } from "@/lib/db";
import type { MasterySnapshot } from "@/lib/types/mastery";

// ─── FSRS Parameters ──────────────────────────────────────────────────────

/** Controls how much stability grows on success. */
const GROWTH_FACTOR = 0.9;
/** Exponent on difficulty — harder concepts grow stability slower. */
const DIFFICULTY_EXP = 0.5;
/** Decay rate on existing stability — prevents runaway growth. */
const STABILITY_DECAY = 0.05;
/** Multiplier on failure — stability collapses to 30% of previous. */
const FAILURE_FRACTION = 0.3;
/** Default stability for a concept seen once correctly (hours). */
const INITIAL_STABILITY_HOURS = 24;
/** Minimum stability floor (hours). Prevents sub-hour scheduling. */
const MIN_STABILITY_HOURS = 4;
/** Maximum stability cap (hours). ~6 months. */
const MAX_STABILITY_HOURS = 4320;
/** Default retention threshold for "due for review". */
const DEFAULT_REVIEW_THRESHOLD = 0.7;

// ─── Types ────────────────────────────────────────────────────────────────

export interface ConceptForgettingRisk {
  conceptId: string;
  conceptName: string;
  /** Current estimated retention (0-1). 1 = perfect recall, 0 = forgotten. */
  retention: number;
  /** Forgetting risk (0-1). Inverse of retention. */
  risk: number;
  /** Current memory stability in hours. */
  stability: number;
  /** Hours since last successful retrieval. */
  hoursSinceLastSuccess: number;
  /** Hours until retention drops to the target threshold. */
  hoursUntilDue: number;
  /** Whether the concept is due for review now. */
  isDue: boolean;
  /** Current mastery score (0-100). */
  masteryScore: number;
  /** Memory state classification for the Memory Radar. */
  memoryState: MemoryState;
  /** Whether the concept has active misconceptions. */
  hasMisconceptions: boolean;
}

export type MemoryState =
  | "strong"         // retention > 0.85 and mastery >= 70
  | "fragile"        // retention 0.6-0.85
  | "decaying"       // retention < 0.6
  | "misunderstood"  // has misconceptions regardless of retention
  | "never_learned"; // no mastery data or score === 0

// ─── Pure Functions ───────────────────────────────────────────────────────

/**
 * Compute current retention given time elapsed and stability.
 * retention(t) = e^(-t / S)
 */
export function computeRetention(
  hoursSinceLastSuccess: number,
  stability: number
): number {
  if (stability <= 0) return 0;
  if (hoursSinceLastSuccess <= 0) return 1;
  return Math.exp(-hoursSinceLastSuccess / stability);
}

/**
 * Update stability after a retrieval attempt.
 *
 * On success: S grows, but slower for high-stability concepts (diminishing
 * returns) and harder concepts (difficulty factor).
 *
 * On failure: S collapses to FAILURE_FRACTION of current.
 *
 * @param wasCorrect - Whether the retrieval was successful
 * @param previousStability - Current stability in hours
 * @param difficulty - Concept difficulty (0-1, derived from error rate)
 */
export function updateStability(
  wasCorrect: boolean,
  previousStability: number,
  difficulty: number = 0.5
): number {
  const clampedDifficulty = Math.max(0.1, Math.min(1.0, difficulty));
  const clampedStability = Math.max(MIN_STABILITY_HOURS, previousStability);

  if (wasCorrect) {
    const growth =
      1 +
      GROWTH_FACTOR *
        Math.pow(clampedDifficulty, DIFFICULTY_EXP) *
        Math.exp(-STABILITY_DECAY * clampedStability);
    return clamp(clampedStability * growth, MIN_STABILITY_HOURS, MAX_STABILITY_HOURS);
  }

  return clamp(
    clampedStability * FAILURE_FRACTION,
    MIN_STABILITY_HOURS,
    MAX_STABILITY_HOURS
  );
}

/**
 * Compute the optimal interval (in days) until retention drops to target.
 *
 * Solving: targetRetention = e^(-t / S)
 *   => t = -S * ln(targetRetention)
 */
export function computeOptimalInterval(
  stability: number,
  targetRetention: number = 0.85
): number {
  if (stability <= 0 || targetRetention <= 0 || targetRetention >= 1) return 1;
  const hours = -stability * Math.log(targetRetention);
  return Math.max(0.5, Math.round((hours / 24) * 10) / 10); // round to 0.1 days
}

/**
 * Estimate initial stability from response history.
 *
 * Uses the time gaps between successful retrievals to infer how long
 * the student naturally retains the concept.
 */
export function estimateInitialStability(
  responses: Array<{ isCorrect: boolean; answeredAt: Date }>
): number {
  const successes = responses.filter((r) => r.isCorrect);

  if (successes.length < 2) return INITIAL_STABILITY_HOURS;

  // Compute average gap between consecutive successes (in hours)
  let totalGapHours = 0;
  let gaps = 0;

  for (let i = 1; i < successes.length; i++) {
    const gap =
      (successes[i].answeredAt.getTime() - successes[i - 1].answeredAt.getTime()) /
      (1000 * 60 * 60);
    if (gap > 0.5) {
      // ignore sub-30-min gaps (same session)
      totalGapHours += gap;
      gaps++;
    }
  }

  if (gaps === 0) return INITIAL_STABILITY_HOURS;

  const avgGap = totalGapHours / gaps;
  // If student succeeded across gaps of X hours, their stability is at
  // least X hours. Scale up slightly since they retained it.
  return clamp(avgGap * 1.2, INITIAL_STABILITY_HOURS, MAX_STABILITY_HOURS);
}

/**
 * Classify memory state for the Memory Radar visualization.
 */
export function classifyMemoryState(
  retention: number,
  masteryScore: number,
  hasMisconceptions: boolean
): MemoryState {
  if (masteryScore === 0) return "never_learned";
  if (hasMisconceptions) return "misunderstood";
  if (retention > 0.85 && masteryScore >= 70) return "strong";
  if (retention >= 0.6) return "fragile";
  return "decaying";
}

// ─── Database-Backed Functions ────────────────────────────────────────────

/**
 * Compute forgetting risk for all concepts a student has mastery data on
 * within a course.
 */
export async function computeForgettingRisk(
  studentId: string,
  courseId: string
): Promise<ConceptForgettingRisk[]> {
  const masteryRecords = await db.conceptMastery.findMany({
    where: { studentId, concept: { courseId } },
    select: {
      conceptId: true,
      score: true,
      lastAssessedAt: true,
      hasMisconceptions: true,
      history: true,
      concept: { select: { name: true } },
    },
  });

  const now = Date.now();
  const results: ConceptForgettingRisk[] = [];

  for (const record of masteryRecords) {
    const history = (record.history as MasterySnapshot[] | null) ?? [];
    const lastSnapshot = history[history.length - 1];

    // Get stability from history or estimate from timing
    const stability = lastSnapshot?.stability ?? INITIAL_STABILITY_HOURS;

    const lastSuccessTime = record.lastAssessedAt?.getTime() ?? now;
    const hoursSinceLastSuccess = Math.max(0, (now - lastSuccessTime) / (1000 * 60 * 60));

    const retention = computeRetention(hoursSinceLastSuccess, stability);
    const hoursUntilDue = Math.max(
      0,
      -stability * Math.log(DEFAULT_REVIEW_THRESHOLD) - hoursSinceLastSuccess
    );

    results.push({
      conceptId: record.conceptId,
      conceptName: record.concept.name,
      retention,
      risk: 1 - retention,
      stability,
      hoursSinceLastSuccess,
      hoursUntilDue,
      isDue: retention < DEFAULT_REVIEW_THRESHOLD,
      masteryScore: record.score,
      memoryState: classifyMemoryState(retention, record.score, record.hasMisconceptions),
      hasMisconceptions: record.hasMisconceptions,
    });
  }

  return results.sort((a, b) => b.risk - a.risk); // most at-risk first
}

/**
 * Get concepts that are due for review (retention below threshold).
 * Sorted by urgency — most forgotten first.
 */
export async function getDueForReview(
  studentId: string,
  courseId: string,
  threshold: number = DEFAULT_REVIEW_THRESHOLD
): Promise<ConceptForgettingRisk[]> {
  const all = await computeForgettingRisk(studentId, courseId);
  return all.filter((c) => c.retention < threshold);
}

/**
 * Get concepts in the "fragile" zone — retained but at risk.
 * These are ideal warm-up candidates: the student can still recall them
 * but the retrieval strengthens the fading memory.
 */
export async function getFragileConcepts(
  studentId: string,
  courseId: string,
  minRetention: number = 0.5,
  maxRetention: number = 0.8
): Promise<ConceptForgettingRisk[]> {
  const all = await computeForgettingRisk(studentId, courseId);
  return all.filter(
    (c) => c.retention >= minRetention && c.retention <= maxRetention && !c.hasMisconceptions
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
