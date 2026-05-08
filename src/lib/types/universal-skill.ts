/**
 * Phase 15 — Universal Skill Graph: shared types.
 *
 * The DB tables (`universal_concepts`, `universal_concept_links`,
 * `universal_knowledge_states`) are defined in prisma/schema.prisma. The
 * shapes below capture the in-memory views used by the rollup service,
 * the auto-linker, the agent tool, and the UI — separate from the raw
 * Prisma rows so we can evolve them without churning every consumer.
 */

// ─── Auto-linker source ──────────────────────────────────────────────────

export type UniversalLinkSource =
  | "embedding"           // auto-link from cosine search
  | "manual"              // admin script / seed
  | "professor-confirmed"; // borderline link approved from review queue

// Above this cosine, auto-link without review.
export const AUTO_LINK_THRESHOLD = 0.85;
// Below this cosine, mint a singleton universal (no good match exists).
// Between [REVIEW_THRESHOLD, AUTO_LINK_THRESHOLD] requires professor review.
export const REVIEW_THRESHOLD = 0.7;

// Bootstrap DBSCAN params over Concept embeddings. eps=0.18 cosine
// distance ⇔ ≥0.82 similarity, the same band Phase 13 uses for
// misconception clustering — empirically tight enough to keep
// "Big-O" and "asymptotic notation" together but split "recursion" from
// "iteration".
export const BOOTSTRAP_DBSCAN_EPS = 0.18;
export const BOOTSTRAP_DBSCAN_MIN_PTS = 2;

// ─── Rollup ─────────────────────────────────────────────────────────────

/** Per-course KnowledgeState contribution that feeds one rollup. */
export interface ContributingRow {
  conceptId: string;
  courseId: string;
  pKnown: number;
  /** Days since `KnowledgeState.lastUpdated` (>= 0). */
  daysSinceUpdate: number;
  /** From `UniversalConceptLink.mappingConfidence`, in [0, 1]. */
  mappingConfidence: number;
}

/** Result of `rollupPKnown` over a set of contributions. */
export interface UniversalRollup {
  pKnown: number;
  recencyDays: number;
  evidence: Array<ContributingRow & { weight: number }>;
}

// ─── Onboarding boost ────────────────────────────────────────────────────

/** Output of `deriveOnboardingPriors` — one entry per course Concept. */
export interface OnboardingPrior {
  conceptId: string;
  pPrior: number;
  source: "universal" | "default";
  /** Only present when source === "universal". */
  sourceConfidence?: number;
  universalConceptId?: string;
  universalPKnown?: number;
}

// ─── Auto-linker results ─────────────────────────────────────────────────

export type LinkOutcome =
  | "auto-linked"        // cosine >= AUTO_LINK_THRESHOLD
  | "queued-for-review"  // REVIEW_THRESHOLD <= cosine < AUTO_LINK_THRESHOLD
  | "minted-singleton"   // cosine < REVIEW_THRESHOLD
  | "skipped-existing"   // already had a link
  | "skipped-no-embedding"; // embedText returned null (rare)

export interface LinkResult {
  conceptId: string;
  outcome: LinkOutcome;
  universalConceptId?: string;
  cosine?: number;
}

export interface BootstrapSummary {
  conceptsScanned: number;
  conceptsAlreadyLinked: number;
  conceptsLinked: number;
  conceptsMintedSingletons: number;
  conceptsQueuedForReview: number;
  clustersFormed: number;
  embeddingFailures: number;
}

export interface BackfillSummary {
  borderlineLinksScanned: number;
  promotedToAutoLink: number;
  unchanged: number;
  removed: number;
}

// ─── Agent tool view ─────────────────────────────────────────────────────

/** What the `get_universal_skill_state` tool returns to the model. */
export interface UniversalSkillStateView {
  universalConceptId: string;
  universalConceptName: string;
  universalConceptSlug: string;
  pKnown: number;
  recencyDays: number;
  evidence: Array<{
    courseId: string;
    conceptId: string;
    conceptName: string;
    pKnown: number;
    weight: number;
  }>;
}
