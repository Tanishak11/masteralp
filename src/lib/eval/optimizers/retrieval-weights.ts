import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  DEFAULT_WEIGHTS,
  _injectRetrievalWeightsForTest,
  invalidateRetrievalWeights,
  type RetrievalWeightsBag,
} from "@/lib/services/retrieval-weights";
import {
  loadRetrievalFixtures,
  runRetrievalEval,
} from "../retrieval";

// ───────────────────────────────────────────────────────────────────────────
//  Phase 12 Pillar 2 — Bayesian (Latin-Hypercube) tuner for the retrieval
//  blend weights.
//
//  For 2-3 hyperparameters (alphaSignal, betaCosine, minSimilarity) Latin
//  Hypercube + best-of-N is good enough — it samples the search space
//  evenly without an external library. Each candidate is scored by running
//  the retrieval-snapshot fixtures with the candidate's bag injected into
//  the cache, then computing meanRecallAtK.
//
//  Persistence: every candidate writes a RetrievalWeights row (promotedAt
//  null) so the dashboard can surface the trial sweep. The best candidate
//  is flagged in the optimizer summary; an operator promotes manually via
//  the dashboard.
//
//  Cost: pure-DB + cosine SQL per fixture × N fixtures × trialBudget. With
//  ~10 fixtures and trialBudget=24 that's ~240 retrieval calls per cycle,
//  each ~100ms → ~25s total per weekly run. No LLM cost.
// ───────────────────────────────────────────────────────────────────────────

export type OptimizeRetrievalResult = {
  trials: number;
  bestEvalScore: number;
  bestVersion: number | null;
  baselineEvalScore: number;
  fixturesEvaluated: number;
};

type Hyperparameter = {
  name: keyof RetrievalWeightsBag;
  range: [number, number];
};

const DEFAULT_HYPERPARAMS: Hyperparameter[] = [
  { name: "alphaSignal", range: [0.3, 1.0] },
  { name: "betaCosine", range: [0.0, 0.7] },
  { name: "minSimilarity", range: [0.0, 0.4] },
];

export type OptimizeRetrievalOptions = {
  trialBudget?: number;
  /// Override which hyperparameters to tune. Names must exist on
  /// RetrievalWeightsBag. Each candidate inherits all *other* fields from
  /// the current active bag.
  hyperparameters?: Hyperparameter[];
};

export async function optimizeRetrievalWeights(
  opts: OptimizeRetrievalOptions = {},
): Promise<OptimizeRetrievalResult> {
  const trialBudget = Math.max(4, opts.trialBudget ?? 24);
  const hyperparams = opts.hyperparameters ?? DEFAULT_HYPERPARAMS;

  const fixtures = loadRetrievalFixtures();
  if (fixtures.length === 0) {
    logger.warn("optimizeRetrievalWeights: no fixtures on disk; skipping cycle");
    return {
      trials: 0,
      bestEvalScore: 0,
      bestVersion: null,
      baselineEvalScore: 0,
      fixturesEvaluated: 0,
    };
  }

  // Use the current active bag as the baseline shape; sampled hyperparams
  // override these per trial.
  const baseline = await readActiveBagOrDefault();
  const baselineResult = await runRetrievalEval(fixtures);
  const baselineScore = baselineResult.meanRecallAtK;

  // Build the trial set via Latin Hypercube.
  const samples = latinHypercube(trialBudget, hyperparams.length);
  const trials: { bag: RetrievalWeightsBag; score: number }[] = [];
  for (let i = 0; i < trialBudget; i++) {
    const bag: RetrievalWeightsBag = { ...baseline };
    for (let d = 0; d < hyperparams.length; d++) {
      const hp = hyperparams[d];
      const u = samples[i][d];
      const value = hp.range[0] + u * (hp.range[1] - hp.range[0]);
      (bag as Record<string, number>)[hp.name] = round(value, 4);
    }
    _injectRetrievalWeightsForTest(bag);
    try {
      const r = await runRetrievalEval(fixtures);
      trials.push({ bag, score: r.meanRecallAtK });
    } catch (err) {
      logger.warn("optimizeRetrievalWeights: trial failed", {
        trialIndex: i,
        error: err instanceof Error ? err.message : String(err),
      });
      trials.push({ bag, score: 0 });
    }
  }
  // Restore production bag as soon as the eval loop is done.
  invalidateRetrievalWeights();

  // Pick best by score; tie-break on smallest perturbation from baseline so
  // we don't churn unnecessarily.
  trials.sort(
    (a, b) =>
      b.score - a.score ||
      perturbation(a.bag, baseline) - perturbation(b.bag, baseline),
  );
  const best = trials[0];

  // Persist the best candidate (or every candidate? best alone keeps the
  // table compact). We persist the best plus any trial that strictly beats
  // baseline so the dashboard can surface multiple promote candidates.
  const beats = trials.filter((t) => t.score > baselineScore);
  const toPersist = beats.length > 0 ? beats : [best];

  const lastVersion = await db.retrievalWeights.aggregate({
    _max: { version: true },
  });
  let nextVersion = (lastVersion._max.version ?? 0) + 1;

  let bestVersion: number | null = null;
  let bestEvalScore = best.score;
  for (const t of toPersist) {
    const created = await db.retrievalWeights.create({
      data: {
        id: `rw-${Date.now()}-${nextVersion}`,
        version: nextVersion,
        weights: t.bag as unknown as object,
        evalScore: t.score,
        notes: `Optimizer trial: alpha=${t.bag.alphaSignal} beta=${t.bag.betaCosine} minSim=${t.bag.minSimilarity}`,
      },
    });
    if (t === best) {
      bestVersion = created.version;
      bestEvalScore = t.score;
    }
    nextVersion += 1;
  }

  logger.info("optimizeRetrievalWeights: cycle complete", {
    trials: trials.length,
    persisted: toPersist.length,
    baselineScore,
    bestScore: best.score,
    bestVersion,
  });

  return {
    trials: trials.length,
    bestEvalScore,
    bestVersion,
    baselineEvalScore: baselineScore,
    fixturesEvaluated: baselineResult.n,
  };
}

// ─── Helpers ─────────────────────────────────────────────────────────────

async function readActiveBagOrDefault(): Promise<RetrievalWeightsBag> {
  try {
    const row = await db.retrievalWeights.findFirst({
      where: { promotedAt: { not: null }, retiredAt: null },
      orderBy: { promotedAt: "desc" },
      select: { weights: true },
    });
    if (!row) return DEFAULT_WEIGHTS;
    return { ...DEFAULT_WEIGHTS, ...(row.weights as Partial<RetrievalWeightsBag>) };
  } catch {
    return DEFAULT_WEIGHTS;
  }
}

/**
 * Latin Hypercube sample of N points in d dimensions, each coordinate in
 * [0, 1]. Returns an N × d array.
 */
function latinHypercube(n: number, d: number): number[][] {
  const out: number[][] = Array.from({ length: n }, () => new Array<number>(d).fill(0));
  for (let dim = 0; dim < d; dim++) {
    // Stratified samples: one per stratum.
    const strata: number[] = [];
    for (let i = 0; i < n; i++) {
      strata.push((i + Math.random()) / n);
    }
    // Permute.
    for (let i = strata.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [strata[i], strata[j]] = [strata[j], strata[i]];
    }
    for (let i = 0; i < n; i++) out[i][dim] = strata[i];
  }
  return out;
}

/**
 * L2 distance between two bags (only over the keys we actually tune).
 * Used as a tie-breaker so the optimizer prefers smaller perturbations.
 */
function perturbation(a: RetrievalWeightsBag, b: RetrievalWeightsBag): number {
  let sum = 0;
  for (const k of Object.keys(DEFAULT_WEIGHTS) as (keyof RetrievalWeightsBag)[]) {
    const dx = (a[k] as number) - (b[k] as number);
    if (Number.isFinite(dx)) sum += dx * dx;
  }
  return Math.sqrt(sum);
}

function round(x: number, digits: number): number {
  const m = 10 ** digits;
  return Math.round(x * m) / m;
}
