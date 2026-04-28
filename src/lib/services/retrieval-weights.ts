import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

// ───────────────────────────────────────────────────────────────────────────
//  Phase 12 Pillar 2 — RetrievalWeights cache.
//
//  retrieveChunks() reads its blend constants from this cache instead of
//  module-level magic numbers. The cache returns the most recently promoted
//  RetrievalWeights row's `weights` JSON; a 60s TTL means an operator promote
//  takes effect within a minute on every node without coordination.
//
//  Defaults match the constants that lived in retrieval.ts before Phase 12b,
//  so when the table is empty or the row is missing, retrieval behaves
//  identically to the pre-Phase-12b ranker. The blend factor `betaCosine` is
//  defaulted to 0 so the source-fall-back path doesn't introduce cosine
//  influence — a promoted seed row activates the cosine dimension explicitly.
//
//  Safety: a DB read failure logs and returns DEFAULT_WEIGHTS — never trips
//  the production hot path.
// ───────────────────────────────────────────────────────────────────────────

export type RetrievalWeightsBag = {
  /// Linear blend coefficient on the (normalized) signal score.
  alphaSignal: number;
  /// Linear blend coefficient on cosine similarity (0..1). Set to 0 to
  /// disable cosine influence entirely.
  betaCosine: number;
  /// Cosine cutoff — chunks with similarity below this threshold get
  /// `cosine = 0` in the blend. Conservative default 0.0 keeps every
  /// chunk weighted by its raw cosine.
  minSimilarity: number;
  /// Topic-entry bumps. The current code uses 4.5 / 3.2 / 2.2 for
  /// HIGH / MEDIUM / LOW topic importance, with `linkedMul` multiplied in
  /// when the linkage to a curriculum topic is hard rather than soft.
  topicBumpHigh: number;
  topicBumpMedium: number;
  topicBumpLow: number;
  topicLinkedMul: number;
  /// Concept-entry bumps.
  conceptBumpLinked: number;
  conceptBumpUnlinked: number;
  /// Text-level fallback when chunk has no chunkId provenance.
  textFallbackTopic: number;
  textFallbackConcept: number;
  /// Shape preference (definition / formula / example).
  shapePreferBump: number;
  /// Material quality multiplier: score *= qualityBase + qualityRange * quality.
  qualityBase: number;
  qualityRange: number;
  /// Multiplier when the parent material's studyPriority is HIGH.
  highPriorityMul: number;
  /// Exact-phrase boost = exactPhraseFactor × queryTerms.length.
  exactPhraseFactor: number;
  /// Section-title-match boost = sectionMatchFactor × idf per query term.
  sectionMatchFactor: number;
  /// Score assigned to padding chunks (no signal match).
  paddingScore: number;
};

export const DEFAULT_WEIGHTS: RetrievalWeightsBag = {
  alphaSignal: 1.0,
  betaCosine: 0.0,
  minSimilarity: 0.0,
  topicBumpHigh: 4.5,
  topicBumpMedium: 3.2,
  topicBumpLow: 2.2,
  topicLinkedMul: 1.4,
  conceptBumpLinked: 3.0,
  conceptBumpUnlinked: 2.0,
  textFallbackTopic: 1.6,
  textFallbackConcept: 1.2,
  shapePreferBump: 1.5,
  qualityBase: 0.85,
  qualityRange: 0.30,
  highPriorityMul: 1.12,
  exactPhraseFactor: 4,
  sectionMatchFactor: 2,
  paddingScore: 0.1,
};

const TTL_MS = 60_000;

let cache: { at: number; bag: RetrievalWeightsBag; version: number | null } | null = null;

export async function activeRetrievalWeights(): Promise<RetrievalWeightsBag> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.bag;

  let bag: RetrievalWeightsBag = DEFAULT_WEIGHTS;
  let version: number | null = null;

  try {
    const row = await db.retrievalWeights.findFirst({
      where: { promotedAt: { not: null }, retiredAt: null },
      orderBy: { promotedAt: "desc" },
      select: { version: true, weights: true },
    });
    if (row) {
      bag = mergeBag(row.weights);
      version = row.version;
    }
  } catch (err) {
    logger.warn("activeRetrievalWeights: DB read failed; falling back to defaults", {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  cache = { at: Date.now(), bag, version };
  return bag;
}

/**
 * Force-invalidate the cache. Called by the /ops promote endpoint so the
 * new weights take effect immediately rather than waiting for the TTL.
 */
export function invalidateRetrievalWeights(): void {
  cache = null;
}

/**
 * Test/debug helper — returns the cached version number alongside the
 * bag. Useful for the optimizer to log "tuning against vN".
 */
export async function activeRetrievalWeightsWithVersion(): Promise<{
  bag: RetrievalWeightsBag;
  version: number | null;
}> {
  await activeRetrievalWeights();
  return {
    bag: cache?.bag ?? DEFAULT_WEIGHTS,
    version: cache?.version ?? null,
  };
}

/**
 * Test/debug helper — temporarily install a weight bag for the duration
 * of an evaluator's loop. Caller is responsible for invalidating after.
 * Used by the Bayesian tuner to score candidates without hitting the DB.
 */
export function _injectRetrievalWeightsForTest(bag: RetrievalWeightsBag): void {
  cache = { at: Date.now(), bag, version: -1 };
}

function mergeBag(raw: unknown): RetrievalWeightsBag {
  if (!raw || typeof raw !== "object") return DEFAULT_WEIGHTS;
  const partial = raw as Partial<RetrievalWeightsBag>;
  // Coalesce missing fields so an old row with only some keys still works.
  return { ...DEFAULT_WEIGHTS, ...partial };
}
