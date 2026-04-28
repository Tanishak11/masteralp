/**
 * Phase 9 — 2-Parameter Logistic IRT.
 *
 * Pure math, no DB. The DB-aware controller lives in adaptive-test.ts;
 * the calibration runner in scripts/jobs/nightly-irt-calibrate.ts.
 *
 * Model:
 *   P(correct | θ, a, b) = 1 / (1 + exp(-a · (θ − b)))
 *
 *   θ — student ability, logit scale, ~ N(0, 1) prior across the cohort
 *   a — item discrimination (≥ 0 by convention; higher = sharper item)
 *   b — item difficulty, same logit scale as θ
 *
 * Fisher information at θ for one item:
 *   I(θ; a, b) = a² · P · (1 − P)
 *
 * Posterior SE under Gaussian approx:
 *   SE(θ̂) = 1 / √(Σ I(θ̂; a_i, b_i))
 */

export type IRTItem = { a: number; b: number };
export type IRTResponse = IRTItem & { isCorrect: boolean };
export type CalibrationDatum = { theta: number; isCorrect: boolean };
export type DifficultyBucket = "EASY" | "MEDIUM" | "HARD";

/// Below this many responses, item params are treated as un-calibrated
/// and the controller falls back to canned priors keyed off difficulty.
export const IRT_MIN_RESPONSES_FOR_CALIBRATION = 30;

/// Canned 2PL priors (Phase 9 spec). Used when the bank item lacks
/// `irtDifficulty` / `irtDiscrimination` or the calibration sample is
/// below the floor.
export const IRT_DEFAULTS_BY_DIFFICULTY: Record<DifficultyBucket, IRTItem> = {
  EASY:   { b: -1.0, a: 0.8 },
  MEDIUM: { b:  0.0, a: 1.0 },
  HARD:   { b:  1.0, a: 1.2 },
};

const ABILITY_LO = -4.0;
const ABILITY_HI = 4.0;
const A_LO = 0.1;
const A_HI = 4.0;
const SE_FLOOR = 0.05;
const SE_CEILING = 5.0;

const NEWTON_MAX_ITER = 50;
const NEWTON_TOLERANCE = 1e-6;

// ─── Core ───────────────────────────────────────────────────────────────────

export function prob2pl(theta: number, a: number, b: number): number {
  const z = a * (theta - b);
  if (z > 35) return 1;
  if (z < -35) return 0;
  return 1 / (1 + Math.exp(-z));
}

export function fisherInfo(theta: number, a: number, b: number): number {
  const p = prob2pl(theta, a, b);
  return a * a * p * (1 - p);
}

/**
 * Greedy maximum-information selector. Returns the candidate that
 * maximizes Fisher info at θ, or null when candidates is empty. Stable
 * tiebreak: keep the first item seen.
 */
export function selectNextItem<T extends IRTItem>(
  theta: number,
  candidates: readonly T[],
): T | null {
  if (candidates.length === 0) return null;
  let best = candidates[0];
  let bestInfo = fisherInfo(theta, best.a, best.b);
  for (let i = 1; i < candidates.length; i++) {
    const info = fisherInfo(theta, candidates[i].a, candidates[i].b);
    if (info > bestInfo) {
      bestInfo = info;
      best = candidates[i];
    }
  }
  return best;
}

/**
 * Fisher info aggregated across an item set at a fixed θ. Surfaces the
 * SE the controller would land at if it stopped now.
 */
export function posteriorVariance(
  theta: number,
  items: readonly IRTItem[],
): { variance: number; se: number; totalInfo: number } {
  let totalInfo = 0;
  for (const item of items) totalInfo += fisherInfo(theta, item.a, item.b);
  if (totalInfo <= 0) return { variance: Infinity, se: SE_CEILING, totalInfo: 0 };
  const variance = 1 / totalInfo;
  const se = Math.min(SE_CEILING, Math.max(SE_FLOOR, Math.sqrt(variance)));
  return { variance, se, totalInfo };
}

// ─── Ability MLE ────────────────────────────────────────────────────────────

/**
 * MAP estimate of θ under a N(0, 1) prior (standard IRT regularization)
 * given a list of (item, isCorrect) pairs. Damped Newton with step
 * clipping at ±1 logit per iteration so a low-info regime can't push θ
 * to the boundary in a single step.
 *
 * The N(0, 1) prior adds `−θ²/2` to the log-posterior — keeps the MAP
 * finite even with a single observation (where the MLE diverges) and
 * gently shrinks toward the population mean. SE is reported under the
 * same regularized posterior.
 *
 * Edge cases:
 *   - empty responses: returns prior with SE_CEILING (max uncertainty)
 *   - all-correct: θ pushed toward ABILITY_HI, capped by prior shrinkage
 *   - all-wrong:  θ pushed toward ABILITY_LO, capped by prior shrinkage
 */
const STEP_CLIP = 1.0;

export function estimateAbility(
  responses: readonly IRTResponse[],
  prior: number = 0,
): { theta: number; se: number } {
  if (responses.length === 0) {
    return { theta: clampTheta(prior), se: SE_CEILING };
  }

  let theta = clampTheta(prior);
  for (let iter = 0; iter < NEWTON_MAX_ITER; iter++) {
    let firstDeriv = -theta; // N(0, 1) prior gradient
    let secondDeriv = -1; // N(0, 1) prior Hessian
    for (const r of responses) {
      const p = prob2pl(theta, r.a, r.b);
      const x = r.isCorrect ? 1 : 0;
      firstDeriv += r.a * (x - p);
      secondDeriv -= r.a * r.a * p * (1 - p);
    }
    if (Math.abs(secondDeriv) < 1e-12) break;
    let step = firstDeriv / secondDeriv;
    // Damp: clip Newton step magnitude to STEP_CLIP per iteration.
    if (step > STEP_CLIP) step = STEP_CLIP;
    if (step < -STEP_CLIP) step = -STEP_CLIP;
    theta -= step;
    theta = clampTheta(theta);
    if (Math.abs(step) < NEWTON_TOLERANCE) break;
  }

  // SE under the regularized posterior: total info includes the prior's
  // unit information.
  let totalInfo = 1;
  for (const r of responses) totalInfo += fisherInfo(theta, r.a, r.b);
  const se =
    totalInfo > 0
      ? Math.min(SE_CEILING, Math.max(SE_FLOOR, 1 / Math.sqrt(totalInfo)))
      : SE_CEILING;
  return { theta, se };
}

// ─── Item parameter calibration ────────────────────────────────────────────

export type CalibrationResult = {
  a: number;
  b: number;
  iterations: number;
  converged: boolean;
};

/**
 * Joint MLE of (a, b) for one item, with student abilities held fixed
 * at the supplied `theta` per response. Newton-Raphson on the 2PL
 * log-likelihood with bounded params and a 50-iter cap.
 *
 * This is the "joint MLE" pattern from Bock & Aitkin 1981 — known to
 * be biased for small samples (≤ 100 students) but adequate at the
 * scale we're targeting (calibration only fires once a question crosses
 * IRT_MIN_RESPONSES_FOR_CALIBRATION). When the cohort grows past ~10k
 * responses per item we should swap to marginal MLE under N(0,1).
 */
export function mle2pl(
  data: readonly CalibrationDatum[],
  initial: IRTItem = { a: 1.0, b: 0.0 },
): CalibrationResult {
  if (data.length === 0) {
    return { a: initial.a, b: initial.b, iterations: 0, converged: false };
  }
  let a = clamp(initial.a, A_LO, A_HI);
  let b = clamp(initial.b, ABILITY_LO, ABILITY_HI);

  for (let iter = 0; iter < NEWTON_MAX_ITER; iter++) {
    let dLda = 0;
    let dLdb = 0;
    let d2Lda2 = 0;
    let d2Ldb2 = 0;
    let d2Ldab = 0;
    for (const d of data) {
      const p = prob2pl(d.theta, a, b);
      const x = d.isCorrect ? 1 : 0;
      const tb = d.theta - b;
      const w = p * (1 - p);
      dLda += (x - p) * tb;
      dLdb += -(x - p) * a;
      d2Lda2 += -w * tb * tb;
      d2Ldb2 += -w * a * a;
      // ∂²L/∂a∂b = Σ [a · w · (θ − b) + (p − x)]   (see derivation in irt.test)
      d2Ldab += a * w * tb + (p - x);
    }

    const det = d2Lda2 * d2Ldb2 - d2Ldab * d2Ldab;
    if (Math.abs(det) < 1e-12) break;
    // 2x2 Newton step: [a, b] -= H^{-1} · grad
    const stepA = (d2Ldb2 * dLda - d2Ldab * dLdb) / det;
    const stepB = (d2Lda2 * dLdb - d2Ldab * dLda) / det;
    a = clamp(a - stepA, A_LO, A_HI);
    b = clamp(b - stepB, ABILITY_LO, ABILITY_HI);
    if (
      Math.abs(stepA) < NEWTON_TOLERANCE &&
      Math.abs(stepB) < NEWTON_TOLERANCE
    ) {
      return { a, b, iterations: iter + 1, converged: true };
    }
  }
  return { a, b, iterations: NEWTON_MAX_ITER, converged: false };
}

// ─── BKT ↔ IRT bridge ──────────────────────────────────────────────────────

/**
 * Convert a BKT pKnown into a logit-scale ability prior for IRT. This
 * is the warm-start the controller hands to estimateAbility before the
 * student answers their first item in a test.
 */
export function pKnownToTheta(pKnown: number): number {
  const p = clamp(pKnown, 0.001, 0.999);
  return Math.log(p / (1 - p));
}

export function thetaToPKnown(theta: number): number {
  return prob2pl(theta, 1.0, 0.0);
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function clampTheta(x: number): number {
  return clamp(x, ABILITY_LO, ABILITY_HI);
}

function clamp(x: number, lo: number, hi: number): number {
  if (x < lo) return lo;
  if (x > hi) return hi;
  return x;
}
