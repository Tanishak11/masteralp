/**
 * BKT Calibration Eval — Phase 8 entry to the eval harness.
 *
 * Two assertions per fixture:
 *   1. Posterior recovery — replay observations through `bktUpdate` and
 *      compare to a reference implementation written inline below. Passes
 *      when ≥ minPassRatio of timesteps land within 0.1 of the
 *      reference. This is mostly a regression guard; the reference impl
 *      is intentionally re-derived in this file so a future tweak to
 *      `src/lib/services/bkt.ts` that breaks the formula will fail here.
 *
 *   2. EM convergence — feed the same simulated cohort to
 *      `fitCohortParams` and verify the recovered params land within
 *      emMaxParamError of the generative truth. Loose by design (100
 *      observations is a small EM sample); intent is to catch numeric
 *      regressions, not benchmark a research-grade fitter.
 *
 * Determinism: each fixture pins a seed for `mulberry32`. Same seed →
 * same observations → same assertions across runs and machines.
 *
 * Run: `pnpm tsx scripts/eval/bkt-calibration.ts`
 * CI:  exits non-zero on any failure.
 */

import fs from "node:fs";
import path from "node:path";
import {
  bktUpdate,
  fitCohortParams,
  type BKTParams,
} from "../../src/lib/services/bkt";

type Fixture = {
  name: string;
  description?: string;
  params: BKTParams;
  students: number;
  T: number;
  seed: number;
  minPassRatio: number;
  emMaxParamError: number;
};

type Result = {
  fixture: string;
  passed: boolean;
  failures: string[];
  stats: {
    totalSteps: number;
    passingSteps: number;
    passRatio: number;
    fittedParams: BKTParams;
    paramErrors: BKTParams;
    emConverged: boolean;
  };
};

// ─── Seeded RNG ─────────────────────────────────────────────────────────────

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ─── Reference BKT (deliberately re-derived) ───────────────────────────────

function referenceBKTStep(
  prior: number,
  params: BKTParams,
  isCorrect: boolean,
): number {
  const { pSlip, pGuess, pTransit } = params;
  let cond: number;
  if (isCorrect) {
    const num = prior * (1 - pSlip);
    const denom = num + (1 - prior) * pGuess;
    cond = denom > 0 ? num / denom : prior;
  } else {
    const num = prior * pSlip;
    const denom = num + (1 - prior) * (1 - pGuess);
    cond = denom > 0 ? num / denom : prior;
  }
  return cond + (1 - cond) * pTransit;
}

// ─── Generative simulation ──────────────────────────────────────────────────

function simulateStudent(
  params: BKTParams,
  T: number,
  rng: () => number,
): { observations: boolean[]; expectedPosterior: number[] } {
  // Sample latent binary state trajectory from the BKT generative model.
  let known = rng() < params.pInit;
  const observations: boolean[] = [];
  for (let t = 0; t < T; t++) {
    const pCorrect = known ? 1 - params.pSlip : params.pGuess;
    observations.push(rng() < pCorrect);
    if (!known && rng() < params.pTransit) known = true;
  }

  // Compute the analytical posterior trajectory from the same observations.
  const expectedPosterior: number[] = [];
  let p = params.pInit;
  for (const obs of observations) {
    p = referenceBKTStep(p, params, obs);
    expectedPosterior.push(p);
  }
  return { observations, expectedPosterior };
}

// ─── Per-fixture eval ──────────────────────────────────────────────────────

const TOLERANCE = 0.1;

function evalFixture(fx: Fixture): Result {
  const rng = mulberry32(fx.seed);
  const cohort: boolean[][] = [];
  let totalSteps = 0;
  let passingSteps = 0;
  const failures: string[] = [];

  for (let s = 0; s < fx.students; s++) {
    const { observations, expectedPosterior } = simulateStudent(
      fx.params,
      fx.T,
      rng,
    );
    cohort.push(observations);

    let p = fx.params.pInit;
    for (let t = 0; t < observations.length; t++) {
      const next = bktUpdate(p, fx.params, observations[t]);
      const diff = Math.abs(next.pKnown - expectedPosterior[t]);
      totalSteps++;
      if (diff < TOLERANCE) passingSteps++;
      p = next.pKnown;
    }
  }

  const passRatio = totalSteps > 0 ? passingSteps / totalSteps : 0;
  if (passRatio < fx.minPassRatio) {
    failures.push(
      `posterior recovery ${passingSteps}/${totalSteps} (${(passRatio * 100).toFixed(1)}%) below minPassRatio ${(fx.minPassRatio * 100).toFixed(0)}%`,
    );
  }

  const fit = fitCohortParams(cohort);
  const paramErrors: BKTParams = {
    pInit: Math.abs(fit.params.pInit - fx.params.pInit),
    pSlip: Math.abs(fit.params.pSlip - fx.params.pSlip),
    pGuess: Math.abs(fit.params.pGuess - fx.params.pGuess),
    pTransit: Math.abs(fit.params.pTransit - fx.params.pTransit),
  };
  const maxErr = Math.max(
    paramErrors.pInit,
    paramErrors.pSlip,
    paramErrors.pGuess,
    paramErrors.pTransit,
  );
  if (maxErr > fx.emMaxParamError) {
    failures.push(
      `EM max-param-error ${maxErr.toFixed(3)} above emMaxParamError ${fx.emMaxParamError.toFixed(3)} (errors: pInit=${paramErrors.pInit.toFixed(3)} pSlip=${paramErrors.pSlip.toFixed(3)} pGuess=${paramErrors.pGuess.toFixed(3)} pTransit=${paramErrors.pTransit.toFixed(3)})`,
    );
  }
  if (!fit.converged) {
    // Not a hard failure — surface as informational.
    failures.push(
      `EM did not converge within iteration cap (still informative; consider raising MAX_EM_ITERATIONS if persistent)`,
    );
  }

  return {
    fixture: fx.name,
    passed: failures.filter((f) => !f.startsWith("EM did not converge")).length === 0,
    failures,
    stats: {
      totalSteps,
      passingSteps,
      passRatio,
      fittedParams: fit.params,
      paramErrors,
      emConverged: fit.converged,
    },
  };
}

// ─── Driver ─────────────────────────────────────────────────────────────────

function loadFixtures(dir: string): Fixture[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as Fixture);
}

function main(): number {
  const fxDir = path.join(__dirname, "data", "fixtures", "bkt-calibration");
  const fixtures = loadFixtures(fxDir);
  if (fixtures.length === 0) {
    console.warn("[bkt-calibration] no fixtures found in", fxDir);
    return 0;
  }

  let totalFailed = 0;
  for (const fx of fixtures) {
    const r = evalFixture(fx);
    if (r.passed) {
      console.log(
        `\u2713 ${r.fixture} \u2014 ${r.stats.passingSteps}/${r.stats.totalSteps} (${(r.stats.passRatio * 100).toFixed(1)}%) posterior; EM ${r.stats.emConverged ? "converged" : "max-iter"}`,
      );
    } else {
      totalFailed++;
      console.error(`\u2717 ${r.fixture}`);
      r.failures.forEach((m) => console.error(`    - ${m}`));
    }
  }
  const status = totalFailed === 0 ? "PASS" : "FAIL";
  console.log(
    `\n[bkt-calibration] ${status} (${fixtures.length - totalFailed}/${fixtures.length})`,
  );
  return totalFailed === 0 ? 0 : 1;
}

if (require.main === module) {
  process.exit(main());
}

export {
  evalFixture,
  simulateStudent,
  referenceBKTStep,
  mulberry32,
  loadFixtures,
};
