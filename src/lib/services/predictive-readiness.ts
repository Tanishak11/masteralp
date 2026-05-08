/**
 * Predictive readiness — 7-day BKT forward-rollout.
 *
 * Pure functions. No DB, no logger, no clock. Given a current BKT
 * posterior + cohort-fitted params, simulate the projected mastery
 * trajectory over a horizon (default 7 days) under an assumed practice
 * frequency. The result powers the predictive sparkline that lives
 * inside the Reasoning Drawer (plan §7.5.2).
 *
 * Why deterministic / pure:
 * - The sparkline must not move on every mouse hover. We compute it
 *   once per Tactician decision and persist on the view-model.
 * - The simulation is a Bayesian forward-rollout (Corbett & Anderson
 *   1995); randomness would make it impossible to compare projections
 *   across alternatives.
 *
 * Pacing model:
 * - We assume each session is `responsesPerSession` graded responses
 *   (default 8) and the student gets each one right at the model's
 *   *current* P(correct) = pKnown·(1−pSlip) + (1−pKnown)·pGuess.
 * - We then weight the BKT update by that probability:
 *     pKnown_next = P(correct) · bktUpdate(prior, ..., true).pKnown
 *                 + (1 − P(correct)) · bktUpdate(prior, ..., false).pKnown
 *   This gives us the *expected* posterior — the smooth curve a student
 *   on this trajectory will trace if behavior matches model assumptions.
 */

import { bktUpdate, DEFAULT_BKT_PARAMS, type BKTParams } from "@/lib/services/bkt";
import type { PredictiveCurve, PredictivePoint } from "@/lib/types/path";

export type ForwardRolloutOptions = {
  /// Current pKnown (0–1).
  currentMastery: number;
  /// Cohort-fitted (or default) BKT parameters for this concept.
  params?: BKTParams;
  /// How many days the projection covers. Default 7 (one week).
  horizonDays?: number;
  /// How many sessions per day the student is expected to do.
  /// Tactician/Strategist set this from the student's recent pattern;
  /// default 1 covers most engaged daily users.
  sessionsPerDay?: number;
  /// How many graded responses per session. The 25-min session journey
  /// (plan §4) targets ~9 questions across 5 blocks.
  responsesPerSession?: number;
};

const DEFAULT_HORIZON_DAYS = 7;
const DEFAULT_SESSIONS_PER_DAY = 1;
const DEFAULT_RESPONSES_PER_SESSION = 9;

/**
 * Build a 7-day predictive mastery curve for a single concept.
 *
 * The output's first point is `dayOffset: 0` with the current mastery
 * (the student starts where they are today). Subsequent points project
 * mastery at the end of each day, assuming the configured pacing.
 */
export function buildPredictiveCurve(args: {
  conceptId: string;
} & ForwardRolloutOptions): PredictiveCurve {
  const horizon = Math.max(1, args.horizonDays ?? DEFAULT_HORIZON_DAYS);
  const sessionsPerDay = Math.max(0, args.sessionsPerDay ?? DEFAULT_SESSIONS_PER_DAY);
  const respPerSession = Math.max(
    1,
    args.responsesPerSession ?? DEFAULT_RESPONSES_PER_SESSION,
  );
  const params = args.params ?? DEFAULT_BKT_PARAMS;

  const points: PredictivePoint[] = [];
  let mastery = clamp01(args.currentMastery);

  // dayOffset 0 = today.
  points.push({ dayOffset: 0, mastery });

  for (let day = 1; day <= horizon; day += 1) {
    const responsesToday = Math.round(sessionsPerDay * respPerSession);
    for (let r = 0; r < responsesToday; r += 1) {
      mastery = expectedNextPosterior(mastery, params);
    }
    points.push({ dayOffset: day, mastery });
  }

  return {
    conceptId: args.conceptId,
    points,
    current: clamp01(args.currentMastery),
    projected: mastery,
    horizonDays: horizon,
  };
}

/**
 * Expected next-step posterior under the BKT model. We marginalize over
 * the (unobserved) outcome by weighting the right-/wrong-conditioned
 * posteriors by their respective marginal probabilities.
 *
 * This is the "mean predictive trajectory" Pearl 2009 §7 — the curve a
 * student following the model in expectation will trace.
 */
function expectedNextPosterior(prior: number, params: BKTParams): number {
  const p = clamp01(prior);
  // Marginal P(correct) at this prior.
  const pCorrect = clamp01(p * (1 - params.pSlip) + (1 - p) * params.pGuess);
  const ifRight = bktUpdate(p, params, true).pKnown;
  const ifWrong = bktUpdate(p, params, false).pKnown;
  return clamp01(pCorrect * ifRight + (1 - pCorrect) * ifWrong);
}

/**
 * Counterfactual: what does mastery look like if the student does
 * *nothing* on this concept for the horizon? With no-forgetting BKT,
 * mastery is flat (no transitions without observations). We still emit
 * the curve so the drawer can show "here's flat vs here's projected."
 *
 * If we later add forgetting-curve decay (plan §5.2 spaced repetition),
 * this is where the decay lands.
 */
export function buildSkipCurve(args: {
  conceptId: string;
  currentMastery: number;
  horizonDays?: number;
}): PredictiveCurve {
  const horizon = Math.max(1, args.horizonDays ?? DEFAULT_HORIZON_DAYS);
  const m = clamp01(args.currentMastery);
  const points: PredictivePoint[] = [];
  for (let day = 0; day <= horizon; day += 1) {
    points.push({ dayOffset: day, mastery: m });
  }
  return {
    conceptId: args.conceptId,
    points,
    current: m,
    projected: m,
    horizonDays: horizon,
  };
}

/**
 * Counterfactual delta — the signed difference between projected and
 * skip trajectories at the end of the horizon. Used by the
 * "what if I skip today?" toggle in the Reasoning Drawer.
 */
export function projectedReadinessDelta(args: {
  withPractice: PredictiveCurve;
  withoutPractice: PredictiveCurve;
}): number {
  return args.withPractice.projected - args.withoutPractice.projected;
}

function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  if (x < 0) return 0;
  if (x > 1) return 1;
  return x;
}
