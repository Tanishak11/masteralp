/**
 * Phase 8 — Bayesian Knowledge Tracing.
 *
 * Pure functions only. No DB, no logger, no clock. The DB-aware wrappers
 * live in `knowledge-state.ts`; the EM cohort fitter is called from the
 * nightly cron in `scripts/jobs/nightly-bkt-fit.ts`. Keeping this file
 * pure makes the calibration eval (`scripts/eval/bkt-calibration.ts`)
 * trivially fast and free of fixtures.
 *
 * Model assumptions (Corbett & Anderson 1995):
 *   - Two latent states: known (K) / not-known (U).
 *   - No forgetting:  P(K_t | K_{t-1}) = 1.
 *   - Transition only at U → K, governed by `pTransit`.
 *   - Observation noise: `pSlip` is P(wrong | K), `pGuess` is P(correct | U).
 *
 * Identifiability constraint (Beck & Chang 2007): we clamp pSlip ≤ 0.3
 * and pGuess ≤ 0.4 during EM so the fit doesn't drift into the
 * "model knows the right answer is the wrong one" basin.
 */

export type BKTParams = {
  pInit: number;
  pSlip: number;
  pGuess: number;
  pTransit: number;
};

/// Conservative defaults used when no cohort fit exists yet. Picked to
/// match the Corbett-Anderson canonical values for an MCQ corpus.
export const DEFAULT_BKT_PARAMS: BKTParams = Object.freeze({
  pInit: 0.2,
  pSlip: 0.1,
  pGuess: 0.25,
  pTransit: 0.15,
});

/// Below this threshold, EM-fitted params are unreliable and callers
/// should fall back to defaults. Used by the nightly cron and the
/// knowledge-state seeder.
export const COHORT_FIT_MIN_RESPONSES = 30;

const PARAM_FLOOR = 1e-3;
const PARAM_CEILING = 1 - 1e-3;
const PSLIP_MAX = 0.3;
const PGUESS_MAX = 0.4;

const MAX_EM_ITERATIONS = 100;
const EM_TOLERANCE = 1e-4;

// ─── Single-step posterior update ──────────────────────────────────────────

/**
 * One BKT step: condition the prior on the observed correctness, then
 * apply the discrete learning transition. Returns the new pKnown plus a
 * Bernoulli-proxy variance (used as the IRT prior in Phase 9).
 *
 * Microseconds. Called inline from `mastery.ts:updateConceptMastery`.
 */
export function bktUpdate(
  prior: number,
  params: BKTParams,
  isCorrect: boolean,
): { pKnown: number; variance: number } {
  const p = clamp01(prior);
  const { pSlip, pGuess, pTransit } = params;

  let pKnownGivenObs: number;
  if (isCorrect) {
    const num = p * (1 - pSlip);
    const denom = num + (1 - p) * pGuess;
    pKnownGivenObs = denom > 0 ? num / denom : p;
  } else {
    const num = p * pSlip;
    const denom = num + (1 - p) * (1 - pGuess);
    pKnownGivenObs = denom > 0 ? num / denom : p;
  }

  const pKnown = clamp01(pKnownGivenObs + (1 - pKnownGivenObs) * pTransit);
  return { pKnown, variance: pKnown * (1 - pKnown) };
}

// ─── Forward-backward over a single sequence ───────────────────────────────

/**
 * Rescaled forward-backward for the 2-state BKT HMM. Returns posterior
 * marginals γ (P(K_t | obs)), transition expectations ξ_{t-1} (P(U_{t-1},
 * K_t | obs)), and the sequence log-likelihood (used to test EM
 * convergence). Length conventions: γ has length T, ξ has length T−1.
 */
function forwardBackward(
  obs: readonly boolean[],
  params: BKTParams,
): { gamma: number[]; xi: number[]; logLikelihood: number } {
  const T = obs.length;
  if (T === 0) return { gamma: [], xi: [], logLikelihood: 0 };

  const { pInit, pSlip, pGuess, pTransit } = params;
  const emitK = (correct: boolean) => (correct ? 1 - pSlip : pSlip);
  const emitU = (correct: boolean) => (correct ? pGuess : 1 - pGuess);

  const alphaK = new Array<number>(T);
  const alphaU = new Array<number>(T);
  const scale = new Array<number>(T);

  // t = 0
  let aK = pInit * emitK(obs[0]);
  let aU = (1 - pInit) * emitU(obs[0]);
  let s = aK + aU;
  scale[0] = s;
  alphaK[0] = s > 0 ? aK / s : 0;
  alphaU[0] = s > 0 ? aU / s : 0;

  for (let t = 1; t < T; t++) {
    // BKT no-forgetting: trans(K,K)=1, trans(K,U)=0
    aK = (alphaK[t - 1] * 1 + alphaU[t - 1] * pTransit) * emitK(obs[t]);
    aU = alphaU[t - 1] * (1 - pTransit) * emitU(obs[t]);
    s = aK + aU;
    scale[t] = s;
    alphaK[t] = s > 0 ? aK / s : 0;
    alphaU[t] = s > 0 ? aU / s : 0;
  }

  const betaK = new Array<number>(T);
  const betaU = new Array<number>(T);
  betaK[T - 1] = 1;
  betaU[T - 1] = 1;
  for (let t = T - 2; t >= 0; t--) {
    const next = scale[t + 1] || 1;
    const bK = emitK(obs[t + 1]) * betaK[t + 1];
    const bU =
      pTransit * emitK(obs[t + 1]) * betaK[t + 1] +
      (1 - pTransit) * emitU(obs[t + 1]) * betaU[t + 1];
    betaK[t] = bK / next;
    betaU[t] = bU / next;
  }

  const gamma = new Array<number>(T);
  for (let t = 0; t < T; t++) {
    const numK = alphaK[t] * betaK[t];
    const numU = alphaU[t] * betaU[t];
    const denom = numK + numU;
    gamma[t] = denom > 0 ? numK / denom : 0;
  }

  // ξ_{t-1} = α'_{t-1}(U) · pTransit · emitK(o_t) · β'_t(K) / scale_t
  const xi = new Array<number>(Math.max(0, T - 1));
  for (let t = 1; t < T; t++) {
    const denom = scale[t] || 1;
    xi[t - 1] = (alphaU[t - 1] * pTransit * emitK(obs[t]) * betaK[t]) / denom;
  }

  let logLikelihood = 0;
  for (let t = 0; t < T; t++) {
    if (scale[t] > 0) logLikelihood += Math.log(scale[t]);
  }

  return { gamma, xi, logLikelihood };
}

// ─── EM cohort fit ─────────────────────────────────────────────────────────

export type CohortFitResult = {
  params: BKTParams;
  iterations: number;
  converged: boolean;
  logLikelihood: number;
  responseCount: number;
};

/**
 * EM fit of BKT parameters over a cohort of student response sequences.
 * Each input sequence is the chronologically-ordered correctness signal
 * for one (student, concept) pair. Sequences with length 0 are dropped.
 *
 * Stops at `MAX_EM_ITERATIONS` or when |ΔlogLik| < `EM_TOLERANCE`. Slip
 * and guess are clamped to ≤ 0.3 / ≤ 0.4 each iteration to keep the fit
 * identifiable per Beck & Chang 2007.
 *
 * Caller is expected to keep defaults (not call this) when the corpus
 * is below `COHORT_FIT_MIN_RESPONSES` total.
 */
export function fitCohortParams(
  sequences: readonly (readonly boolean[])[],
  initial: BKTParams = DEFAULT_BKT_PARAMS,
): CohortFitResult {
  const valid = sequences.filter((s) => s.length > 0);
  const totalN = valid.reduce((sum, s) => sum + s.length, 0);

  if (valid.length === 0) {
    return {
      params: { ...initial },
      iterations: 0,
      converged: false,
      logLikelihood: 0,
      responseCount: 0,
    };
  }

  let params: BKTParams = { ...initial };
  let prevLL = -Infinity;
  let iterations = 0;
  let converged = false;
  let lastLL = 0;

  for (let iter = 0; iter < MAX_EM_ITERATIONS; iter++) {
    let sumGamma0 = 0;
    let sumXi = 0;
    let sumNotKnownPrev = 0;
    let sumGamma = 0;
    let sumGammaWrong = 0;
    let sumNotGamma = 0;
    let sumNotGammaCorrect = 0;
    let totalLL = 0;

    for (const seq of valid) {
      const { gamma, xi, logLikelihood } = forwardBackward(seq, params);
      totalLL += logLikelihood;
      sumGamma0 += gamma[0];

      for (let t = 0; t < gamma.length; t++) {
        sumGamma += gamma[t];
        sumNotGamma += 1 - gamma[t];
        if (seq[t]) {
          sumNotGammaCorrect += 1 - gamma[t];
        } else {
          sumGammaWrong += gamma[t];
        }
      }
      for (let t = 1; t < gamma.length; t++) {
        sumXi += xi[t - 1];
        sumNotKnownPrev += 1 - gamma[t - 1];
      }
    }

    const newPInit = clamp(sumGamma0 / valid.length, PARAM_FLOOR, PARAM_CEILING);
    const newPTransit =
      sumNotKnownPrev > 0
        ? clamp(sumXi / sumNotKnownPrev, PARAM_FLOOR, PARAM_CEILING)
        : params.pTransit;
    const newPSlip =
      sumGamma > 0
        ? clamp(sumGammaWrong / sumGamma, PARAM_FLOOR, PSLIP_MAX)
        : params.pSlip;
    const newPGuess =
      sumNotGamma > 0
        ? clamp(sumNotGammaCorrect / sumNotGamma, PARAM_FLOOR, PGUESS_MAX)
        : params.pGuess;

    params = {
      pInit: newPInit,
      pSlip: newPSlip,
      pGuess: newPGuess,
      pTransit: newPTransit,
    };
    iterations = iter + 1;
    lastLL = totalLL;
    if (Math.abs(totalLL - prevLL) < EM_TOLERANCE) {
      converged = true;
      break;
    }
    prevLL = totalLL;
  }

  return {
    params,
    iterations,
    converged,
    logLikelihood: lastLL,
    responseCount: totalN,
  };
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function clamp01(x: number): number {
  if (x < 0) return 0;
  if (x > 1) return 1;
  return x;
}

function clamp(x: number, lo: number, hi: number): number {
  if (x < lo) return lo;
  if (x > hi) return hi;
  return x;
}
