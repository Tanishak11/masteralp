/**
 * Phase 15 — Universal Skill Graph: auto-linker.
 *
 * Three entry points:
 *
 *   linkConceptToUniversal(conceptId)
 *     Inline path called from Concept-create routes. Embeds the new
 *     Concept's name, finds the cosine-nearest UniversalConcept, and
 *     either auto-links, queues for professor review, or mints a
 *     singleton universal — all gated by the thresholds in
 *     `src/lib/types/universal-skill.ts`.
 *
 *   bootstrapUniversalConceptsFromExisting()
 *     One-shot DBSCAN pass over every unlinked Concept embedding.
 *     Called manually after a fresh deploy and re-run nightly to absorb
 *     newly-minted singletons into larger clusters as the corpus grows.
 *     Mirrors Phase 13's `cohort/dbscan.ts` cluster pattern.
 *
 *   backfillBorderlineLinks()
 *     Daily cron sub-step. Re-cosines each in-review-queue link against
 *     the latest UniversalConcept embeddings; promotes to
 *     auto-linked when the cosine has crept above AUTO_LINK_THRESHOLD
 *     (e.g. because the canonical UniversalConcept's name was sharpened).
 *
 * Pure-deterministic where possible — the only LLM call is `embedText`
 * (existing helper). Cluster math + cosine search are pure functions
 * imported from existing services.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  cosineSimilarity,
  embedText,
  embedTextBatch,
  persistEmbedding,
  vectorLiteral,
} from "@/lib/services/embeddings";
import { dbscanCosine } from "@/lib/services/cohort/dbscan";
import {
  AUTO_LINK_THRESHOLD,
  BOOTSTRAP_DBSCAN_EPS,
  BOOTSTRAP_DBSCAN_MIN_PTS,
  REVIEW_THRESHOLD,
  type BackfillSummary,
  type BootstrapSummary,
  type LinkResult,
  type UniversalLinkSource,
} from "@/lib/types/universal-skill";

// ─── Helpers ────────────────────────────────────────────────────────────

/**
 * Synthetic user-id namespace for auto-linker events. The LearningEvent
 * table requires a userId but doesn't FK it, so we use a stable
 * `system:` prefix that /ops can filter out of per-user activity views.
 * Mirrors Phase 13's `cohort-cron-${courseId}` pattern.
 */
const SYSTEM_LINKER_USER_ID = "system:universal-skill-linker";

async function logSystemLinkEvent(args: {
  conceptId: string;
  universalConceptId: string;
  mappingConfidence: number;
  outcome: "auto-linked" | "queued-for-review" | "minted-singleton";
}): Promise<void> {
  try {
    await db.learningEvent.create({
      data: {
        type: "UNIVERSAL_LINK_AUTO_CREATED",
        userId: SYSTEM_LINKER_USER_ID,
        conceptId: args.conceptId,
        payload: {
          universalConceptId: args.universalConceptId,
          mappingConfidence: args.mappingConfidence,
          outcome: args.outcome,
          source: "embedding",
        },
      },
    });
  } catch (err) {
    logger.warn("logSystemLinkEvent: failed", {
      conceptId: args.conceptId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/**
 * Disambiguate a slug if a UniversalConcept with that base slug already
 * exists. Appends `-2`, `-3`, ... until a free slot opens. UniversalConcept
 * count grows linearly with concept count so this stays cheap.
 */
async function uniqueSlug(base: string): Promise<string> {
  let candidate = base || `concept-${Date.now()}`;
  let n = 2;
  // The unique index will reject duplicates anyway; this is just to
  // avoid a noisy retry loop on the common case.
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const hit = await db.universalConcept.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!hit) return candidate;
    candidate = `${base}-${n}`;
    n++;
    if (n > 50) {
      // Safety valve.
      return `${base}-${Date.now()}`;
    }
  }
}

/**
 * Find the cosine-nearest UniversalConcept to a given vector. Returns
 * null if no UniversalConcepts exist yet (i.e. fresh deploy, pre-bootstrap).
 *
 * Uses pgvector's `<=>` cosine-distance operator (returns 1 - cosine
 * similarity); we sort ascending and take the top result. Distance is
 * converted back to similarity for the threshold checks.
 */
async function findNearestUniversal(
  vector: number[],
): Promise<{ id: string; cosine: number } | null> {
  const lit = vectorLiteral(vector);
  const rows = await db.$queryRawUnsafe<
    Array<{ id: string; distance: number }>
  >(
    `SELECT "id", ("embedding" <=> $1::vector) AS distance
     FROM "universal_concepts"
     WHERE "embedding" IS NOT NULL
     ORDER BY "embedding" <=> $1::vector
     LIMIT 1`,
    lit,
  );
  if (rows.length === 0) return null;
  const top = rows[0];
  return { id: top.id, cosine: 1 - Number(top.distance) };
}

/**
 * Mint a UniversalConcept from a single Concept name (singleton-cluster
 * case). Embeds the name and persists the row. Returns the new id.
 */
async function mintSingletonUniversal(
  conceptName: string,
  embedding: number[],
): Promise<string> {
  const slug = await uniqueSlug(slugify(conceptName));
  const created = await db.universalConcept.create({
    data: {
      slug,
      name: conceptName,
    },
    select: { id: true },
  });
  await persistEmbedding({
    refType: "UniversalConcept",
    refId: created.id,
    vector: embedding,
  });
  return created.id;
}

/**
 * Insert a UniversalConceptLink row. Idempotent on the conceptId unique
 * index — caller is responsible for the "already linked" check.
 */
async function insertLink(args: {
  conceptId: string;
  universalConceptId: string;
  mappingConfidence: number;
  source: UniversalLinkSource;
  reviewedAt?: Date | null;
}): Promise<void> {
  await db.universalConceptLink.create({
    data: {
      conceptId: args.conceptId,
      universalConceptId: args.universalConceptId,
      mappingConfidence: args.mappingConfidence,
      source: args.source,
      reviewedAt: args.reviewedAt ?? null,
    },
  });
}

// ─── Inline path: link a single Concept ─────────────────────────────────

/**
 * Embed one course Concept and decide its link outcome. Idempotent —
 * if a link already exists for this conceptId, returns
 * `skipped-existing` without touching anything.
 *
 * Failure modes are swallowed (logged warn) — the upstream Concept
 * create must always succeed even if the linker hits a transient
 * embedding error. The nightly backfill will retry.
 */
export async function linkConceptToUniversal(
  conceptId: string,
): Promise<LinkResult> {
  const concept = await db.concept.findUnique({
    where: { id: conceptId },
    select: {
      id: true,
      name: true,
      universalLink: { select: { id: true } },
    },
  });
  if (!concept) {
    return { conceptId, outcome: "skipped-existing" };
  }
  if (concept.universalLink) {
    return { conceptId, outcome: "skipped-existing" };
  }

  let vec: number[] | null = null;
  try {
    vec = await embedText(concept.name);
  } catch (err) {
    logger.warn("linkConceptToUniversal: embedText threw", {
      conceptId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
  if (!vec) {
    return { conceptId, outcome: "skipped-no-embedding" };
  }

  const nearest = await findNearestUniversal(vec);

  // Empty universe ⇒ mint singleton.
  if (!nearest) {
    const newId = await mintSingletonUniversal(concept.name, vec);
    await insertLink({
      conceptId,
      universalConceptId: newId,
      mappingConfidence: 1.0,
      source: "embedding",
      reviewedAt: new Date(),
    });
    await logSystemLinkEvent({
      conceptId,
      universalConceptId: newId,
      mappingConfidence: 1.0,
      outcome: "minted-singleton",
    });
    return {
      conceptId,
      outcome: "minted-singleton",
      universalConceptId: newId,
      cosine: 1,
    };
  }

  if (nearest.cosine >= AUTO_LINK_THRESHOLD) {
    await insertLink({
      conceptId,
      universalConceptId: nearest.id,
      mappingConfidence: nearest.cosine,
      source: "embedding",
      reviewedAt: new Date(),
    });
    await logSystemLinkEvent({
      conceptId,
      universalConceptId: nearest.id,
      mappingConfidence: nearest.cosine,
      outcome: "auto-linked",
    });
    return {
      conceptId,
      outcome: "auto-linked",
      universalConceptId: nearest.id,
      cosine: nearest.cosine,
    };
  }

  if (nearest.cosine >= REVIEW_THRESHOLD) {
    await insertLink({
      conceptId,
      universalConceptId: nearest.id,
      mappingConfidence: nearest.cosine,
      source: "embedding",
      reviewedAt: null, // queue for review
    });
    await logSystemLinkEvent({
      conceptId,
      universalConceptId: nearest.id,
      mappingConfidence: nearest.cosine,
      outcome: "queued-for-review",
    });
    return {
      conceptId,
      outcome: "queued-for-review",
      universalConceptId: nearest.id,
      cosine: nearest.cosine,
    };
  }

  // Below REVIEW_THRESHOLD ⇒ no good match anywhere. Mint a singleton.
  const newId = await mintSingletonUniversal(concept.name, vec);
  await insertLink({
    conceptId,
    universalConceptId: newId,
    mappingConfidence: 1.0,
    source: "embedding",
    reviewedAt: new Date(),
  });
  await logSystemLinkEvent({
    conceptId,
    universalConceptId: newId,
    mappingConfidence: 1.0,
    outcome: "minted-singleton",
  });
  return {
    conceptId,
    outcome: "minted-singleton",
    universalConceptId: newId,
    cosine: nearest.cosine,
  };
}

/**
 * Convenience: link many concept ids in one shot. Sequential (not
 * parallel) — keeps embedding API rate-limited and avoids slug-collision
 * races when several singletons are minted at the same time.
 */
export async function linkConceptsToUniversal(
  conceptIds: string[],
): Promise<LinkResult[]> {
  const out: LinkResult[] = [];
  for (const id of conceptIds) {
    try {
      out.push(await linkConceptToUniversal(id));
    } catch (err) {
      logger.warn("linkConceptsToUniversal: per-concept failure", {
        conceptId: id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return out;
}

// ─── Bootstrap: cluster every unlinked Concept ──────────────────────────

/**
 * Cluster every Concept that has no UniversalConceptLink yet via DBSCAN
 * over fresh embeddings, mint a UniversalConcept per cluster, and link
 * all members. Noise points fall through to the inline path
 * (`linkConceptToUniversal`) where they may match an existing universal
 * or be minted as singletons.
 *
 * Re-runnable: clusters are recomputed from scratch each run, but
 * already-linked Concepts are skipped, so re-running just absorbs
 * newly-minted singletons into bigger clusters as the corpus grows.
 *
 * dryRun=true returns the summary without writing anything.
 */
export async function bootstrapUniversalConceptsFromExisting(opts?: {
  dryRun?: boolean;
}): Promise<BootstrapSummary> {
  const dryRun = opts?.dryRun ?? false;
  const summary: BootstrapSummary = {
    conceptsScanned: 0,
    conceptsAlreadyLinked: 0,
    conceptsLinked: 0,
    conceptsMintedSingletons: 0,
    conceptsQueuedForReview: 0,
    clustersFormed: 0,
    embeddingFailures: 0,
  };

  const concepts = await db.concept.findMany({
    where: { universalLink: null },
    select: { id: true, name: true },
    orderBy: { id: "asc" },
  });
  summary.conceptsScanned = concepts.length;
  if (concepts.length === 0) {
    return summary;
  }

  // Embed all in batch — embedTextBatch chunks internally (100/call).
  const vectors = await embedTextBatch(concepts.map((c) => c.name));
  const points = concepts
    .map((c, i) => {
      const v = vectors[i];
      if (!v) {
        summary.embeddingFailures++;
        return null;
      }
      return { id: c.id, vec: v, name: c.name };
    })
    .filter((p): p is { id: string; vec: number[]; name: string } => p !== null);

  if (points.length === 0) {
    return summary;
  }

  // Cluster.
  const clusterResult = dbscanCosine(
    points.map(({ id, vec }) => ({ id, vec })),
    BOOTSTRAP_DBSCAN_EPS,
    BOOTSTRAP_DBSCAN_MIN_PTS,
  );

  if (dryRun) {
    summary.clustersFormed = clusterResult.clusters.length;
    return summary;
  }

  const pointById = new Map(points.map((p) => [p.id, p]));

  // For each cluster, mint a UniversalConcept whose name = the
  // member-Concept whose embedding is closest to the cluster centroid.
  // Persist the centroid as the UniversalConcept's embedding so future
  // inline matches against this cluster are stable.
  for (const cluster of clusterResult.clusters) {
    const members = cluster.pointIds
      .map((id) => pointById.get(id))
      .filter((p): p is { id: string; vec: number[]; name: string } =>
        Boolean(p),
      );
    if (members.length === 0) continue;
    const centroid = computeCentroid(members.map((m) => m.vec));
    const closest = members.reduce((best, m) => {
      const sim = cosineSimilarity(centroid, m.vec);
      return sim > best.sim ? { sim, member: m } : best;
    }, { sim: -Infinity, member: members[0] });

    const universalId = await mintSingletonUniversal(
      closest.member.name,
      centroid,
    );
    summary.clustersFormed++;
    for (const m of members) {
      const sim = cosineSimilarity(centroid, m.vec);
      try {
        await insertLink({
          conceptId: m.id,
          universalConceptId: universalId,
          mappingConfidence: sim,
          source: "embedding",
          reviewedAt: new Date(),
        });
        summary.conceptsLinked++;
      } catch (err) {
        logger.warn("bootstrap: cluster-member insertLink failed", {
          conceptId: m.id,
          universalConceptId: universalId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  // Noise points: route through inline path so they may snap to an
  // existing universal (created earlier in this same run, e.g.) or get
  // minted as singletons.
  for (const noiseId of clusterResult.noisePointIds) {
    try {
      const result = await linkConceptToUniversal(noiseId);
      if (result.outcome === "auto-linked") summary.conceptsLinked++;
      else if (result.outcome === "minted-singleton")
        summary.conceptsMintedSingletons++;
      else if (result.outcome === "queued-for-review")
        summary.conceptsQueuedForReview++;
    } catch (err) {
      logger.warn("bootstrap: noise-point link failed", {
        conceptId: noiseId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return summary;
}

function computeCentroid(vectors: number[][]): number[] {
  if (vectors.length === 0) return [];
  const dim = vectors[0].length;
  const out = new Array<number>(dim).fill(0);
  for (const v of vectors) {
    for (let i = 0; i < dim; i++) out[i] += v[i];
  }
  for (let i = 0; i < dim; i++) out[i] /= vectors.length;
  return out;
}

// ─── Backfill: re-evaluate borderline links ─────────────────────────────

/**
 * Walk every UniversalConceptLink whose `reviewedAt IS NULL` (i.e. it's
 * sitting in the professor review queue) and re-cosine against the
 * UniversalConcept's current embedding. If the cosine has crept above
 * AUTO_LINK_THRESHOLD (e.g. because the universal's centroid was
 * sharpened by another concept linking in), promote to auto-linked.
 *
 * Currently only promotes — never deletes — to avoid yanking a link
 * the professor was about to confirm. Stale rejections are handled by
 * the explicit reject endpoint.
 */
export async function backfillBorderlineLinks(): Promise<BackfillSummary> {
  const summary: BackfillSummary = {
    borderlineLinksScanned: 0,
    promotedToAutoLink: 0,
    unchanged: 0,
    removed: 0,
  };

  const links = await db.universalConceptLink.findMany({
    where: {
      reviewedAt: null,
      source: "embedding",
    },
    select: {
      id: true,
      conceptId: true,
      universalConceptId: true,
      mappingConfidence: true,
      concept: { select: { name: true } },
    },
  });
  summary.borderlineLinksScanned = links.length;
  if (links.length === 0) return summary;

  // Read the universal embeddings in one batch.
  const universalIds = Array.from(
    new Set(links.map((l) => l.universalConceptId)),
  );
  const litList = universalIds.map((id) => `'${id}'`).join(",");
  const universalRows =
    universalIds.length === 0
      ? []
      : await db.$queryRawUnsafe<
          Array<{ id: string; embedding: string | null }>
        >(
          `SELECT "id", "embedding"::text AS embedding FROM "universal_concepts" WHERE "id" IN (${litList})`,
        );
  const embedByUniversal = new Map<string, number[]>();
  for (const r of universalRows) {
    if (!r.embedding) continue;
    const inner = r.embedding.startsWith("[")
      ? r.embedding.slice(1, -1)
      : r.embedding;
    const vec = inner.split(",").map((x) => Number(x));
    if (vec.length === 1536 && vec.every(Number.isFinite)) {
      embedByUniversal.set(r.id, vec);
    }
  }

  for (const link of links) {
    const universalVec = embedByUniversal.get(link.universalConceptId);
    if (!universalVec) {
      summary.unchanged++;
      continue;
    }
    const conceptVec = await embedText(link.concept.name);
    if (!conceptVec) {
      summary.unchanged++;
      continue;
    }
    const cosine = cosineSimilarity(conceptVec, universalVec);
    if (cosine >= AUTO_LINK_THRESHOLD) {
      await db.universalConceptLink.update({
        where: { id: link.id },
        data: {
          mappingConfidence: cosine,
          reviewedAt: new Date(),
        },
      });
      summary.promotedToAutoLink++;
    } else {
      summary.unchanged++;
    }
  }
  return summary;
}
