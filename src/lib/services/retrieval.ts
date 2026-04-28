import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { embedText, vectorLiteral } from "@/lib/services/embeddings";
import { activeRetrievalWeights } from "@/lib/services/retrieval-weights";

// ───────────────────────────────────────────────────────────────────────────
//  MasterAlp retrieval v2
//  ─────────────────
//  Multi-signal chunk ranking for grounded generation. Unlike v1 (raw BM25
//  text match), v2 blends:
//    • token TF × IDF on query terms
//    • topic-entry overlap (chunks whose parent material has a topic entry
//      matching a topic hint get a large boost)
//    • concept-entry overlap (same idea, slightly smaller)
//    • section-title overlap
//    • phrase bonus (exact weak-topic phrase appears in chunk)
//    • material quality × insight confidence bump
//    • link-confidence bump (chunks in materials whose topics are exactly
//      linked to the course graph are preferred over UNLINKED noise)
//    • per-chunk metadata bonus when semanticLabel contains "definition",
//      "formula", "example" and the caller requested that shape
//
//  The ranker also returns per-chunk `matchReasons[]` so downstream UI can
//  explain to professors and students WHY a chunk was selected for them.
// ───────────────────────────────────────────────────────────────────────────

export interface RetrievedChunk {
  id: string;
  materialId: string;
  materialTitle: string;
  text: string;
  chunkIndex: number;
  pageNumber: number | null;
  sectionTitle: string | null;
  /** Final blended score used for ranking. */
  relevanceScore: number;
  /** Human-readable reasons this chunk scored well. For explainability UI. */
  matchReasons: string[];
  /** Quality of the parent material (0–1). */
  materialQuality?: number | null;
  /** Propagated from extraction / analysis if available. */
  semanticLabel?: string | null;
  /** Importance of the nearest linked topic entry, if any. */
  topicImportance?: "HIGH" | "MEDIUM" | "LOW" | null;
  /** Name of the topic or concept that caused this chunk to rank. Used by the
   *  student-facing citation UI to display a topic label (e.g. "Supply and
   *  Demand") in place of the raw material title. Null when the chunk was
   *  selected purely on text signal with no topic/concept hit. */
  matchedTopic?: string | null;
}

export interface RetrievalOptions {
  materialIds: string[];
  /** Free-text query. Still supported but optional when topic/concept hints
   *  are provided. */
  query?: string;
  /** Weak topic names from mastery data. Chunks in materials whose extracted
   *  topics include any of these get a big boost. */
  topicHints?: string[];
  /** Weak concept names. Similar scoring to topicHints. */
  conceptHints?: string[];
  /** Desired chunk shapes to prefer (e.g. ["definition", "formula"]). */
  preferLabels?: string[];
  /** Max chunks to return. */
  topK?: number;
  userId: string;
  allowedUserIds?: string[];
  /** Include chunks even if no signal matches. Default: true for back-compat,
   *  but callers doing targeted retrieval should pass false so unrelated
   *  chunks never pollute the LLM prompt. */
  includeUnmatched?: boolean;
  /** Who this retrieval is for. "student" paths exclude materials whose
   *  professor has toggled `studentUse=false`; "professor" paths (default)
   *  include every material the caller can read. Pass "student" from every
   *  student-facing feature (tutor, micro-lessons, student-side grounding). */
  audience?: "student" | "professor";
}

// ── Public API ─────────────────────────────────────────────────────────────

export async function retrieveChunks(options: RetrievalOptions): Promise<RetrievedChunk[]> {
  const {
    materialIds,
    query,
    topicHints = [],
    conceptHints = [],
    preferLabels = [],
    topK = 20,
    userId,
    allowedUserIds,
    includeUnmatched = true,
    audience = "professor",
  } = options;

  if (materialIds.length === 0) return [];

  // Phase 12b — load active blend constants. The cache returns DEFAULT_WEIGHTS
  // (matching pre-Phase-12b magic numbers) when the table is empty.
  const bag = await activeRetrievalWeights();

  const userFilter = allowedUserIds && allowedUserIds.length > 0
    ? { userId: { in: allowedUserIds } }
    : { userId };

  // Load materials + their insight + any topic/concept entries in one shot so
  // the per-chunk ranking loop is O(chunks) not O(chunks*queries).
  const materials = await db.material.findMany({
    where: {
      id: { in: materialIds },
      ...userFilter,
      processingStatus: "READY",
      // Honor the professor's per-material opt-out on every student-facing
      // retrieval. Professor-side callers see all materials unchanged.
      ...(audience === "student" ? { studentUse: true } : {}),
    },
    select: {
      id: true,
      title: true,
      userId: true,
      qualityScore: true,
      difficulty: true,
      moduleOrUnit: true,
      insight: {
        select: {
          confidenceScore: true,
          difficultyLevel: true,
          assessmentRelevance: true,
          studyPriority: true,
        },
      },
      materialTopics: {
        select: {
          name: true,
          importance: true,
          sourceChunks: true,
          linkSource: true,
          linkConfidence: true,
        },
      },
      materialConcepts: {
        select: {
          name: true,
          category: true,
          sourceChunks: true,
          linkSource: true,
          linkConfidence: true,
        },
      },
    },
  });

  const validIds = materials.map((m) => m.id);
  if (validIds.length === 0) return [];

  const normalizedTopicHints = topicHints.map(normalize).filter(Boolean);
  const normalizedConceptHints = conceptHints.map(normalize).filter(Boolean);

  // Build per-material indices so we can score chunks without re-querying.
  type MaterialIndex = {
    title: string;
    qualityScore: number | null;
    confidence: number;
    studyPriority: string | null;
    chunkIdTopicBumps: Map<string, { topic: string; importance: string; linked: boolean }[]>;
    chunkIdConceptBumps: Map<string, { concept: string; linked: boolean }[]>;
    topicHintHits: Set<string>;
    conceptHintHits: Set<string>;
  };

  const materialIndex = new Map<string, MaterialIndex>();
  for (const mat of materials) {
    const chunkIdTopicBumps = new Map<string, { topic: string; importance: string; linked: boolean }[]>();
    const chunkIdConceptBumps = new Map<string, { concept: string; linked: boolean }[]>();
    const topicHintHits = new Set<string>();
    const conceptHintHits = new Set<string>();

    for (const mt of mat.materialTopics) {
      const normalized = normalize(mt.name);
      const isHintMatch = normalizedTopicHints.some(
        (h) => normalized.includes(h) || h.includes(normalized)
      );
      if (!isHintMatch) continue;

      topicHintHits.add(mt.name);
      const chunkIds = extractChunkIds(mt.sourceChunks);
      const isLinked = mt.linkSource === "EXACT" || mt.linkSource === "MANUAL";
      for (const cid of chunkIds) {
        const list = chunkIdTopicBumps.get(cid) ?? [];
        list.push({ topic: mt.name, importance: mt.importance, linked: isLinked });
        chunkIdTopicBumps.set(cid, list);
      }
    }

    for (const mc of mat.materialConcepts) {
      const normalized = normalize(mc.name);
      const isHintMatch = normalizedConceptHints.some(
        (h) => normalized.includes(h) || h.includes(normalized)
      );
      if (!isHintMatch) continue;

      conceptHintHits.add(mc.name);
      const chunkIds = extractChunkIds(mc.sourceChunks);
      const isLinked = mc.linkSource === "EXACT" || mc.linkSource === "MANUAL";
      for (const cid of chunkIds) {
        const list = chunkIdConceptBumps.get(cid) ?? [];
        list.push({ concept: mc.name, linked: isLinked });
        chunkIdConceptBumps.set(cid, list);
      }
    }

    materialIndex.set(mat.id, {
      title: mat.title,
      qualityScore: mat.qualityScore,
      confidence: mat.insight?.confidenceScore ?? 0.5,
      studyPriority: mat.insight?.studyPriority ?? null,
      chunkIdTopicBumps,
      chunkIdConceptBumps,
      topicHintHits,
      conceptHintHits,
    });
  }

  // Now fetch chunks for scoring.
  const chunks = await db.materialChunk.findMany({
    where: { materialId: { in: validIds } },
    orderBy: [{ materialId: "asc" }, { chunkIndex: "asc" }],
    select: {
      id: true,
      materialId: true,
      text: true,
      chunkIndex: true,
      pageNumber: true,
      sectionTitle: true,
      semanticLabel: true,
    },
  });

  if (chunks.length === 0) return [];

  const queryText = (query ?? "").trim();
  const queryTerms = tokenize(queryText);

  // Precompute df for IDF on query terms.
  const docFrequency = new Map<string, number>();
  if (queryTerms.length > 0) {
    for (const term of queryTerms) {
      let count = 0;
      for (const chunk of chunks) {
        if (chunk.text.toLowerCase().includes(term)) count++;
      }
      docFrequency.set(term, count);
    }
  }

  const scored: RetrievedChunk[] = [];
  for (const chunk of chunks) {
    const mi = materialIndex.get(chunk.materialId);
    if (!mi) continue;
    const text = chunk.text;
    const lower = text.toLowerCase();
    const section = (chunk.sectionTitle ?? "").toLowerCase();
    const reasons: string[] = [];

    let score = 0;

    // 1) Query term scoring ---------------------------------------------------
    if (queryTerms.length > 0) {
      for (const term of queryTerms) {
        const df = docFrequency.get(term) ?? 1;
        const idf = Math.log(1 + chunks.length / (df + 1));
        const matches = (lower.match(new RegExp(escapeRegex(term), "g")) ?? []).length;
        if (matches === 0) continue;
        const tf = matches / (lower.length / 100 + 1);
        score += tf * idf;
        if (section.includes(term)) {
          score += bag.sectionMatchFactor * idf;
          reasons.push(`section title matches "${term}"`);
        }
      }

      if (queryText && lower.includes(queryText.toLowerCase())) {
        score += queryTerms.length * bag.exactPhraseFactor;
        reasons.push("contains exact query phrase");
      }
    }

    // 2) Topic-entry bump (chunk is provenance for a weak-topic match) -------
    const topicBumps = mi.chunkIdTopicBumps.get(chunk.id);
    if (topicBumps && topicBumps.length > 0) {
      for (const b of topicBumps) {
        const baseBump =
          b.importance === "HIGH"
            ? bag.topicBumpHigh
            : b.importance === "MEDIUM"
              ? bag.topicBumpMedium
              : bag.topicBumpLow;
        const linkedMul = b.linked ? bag.topicLinkedMul : 1.0;
        score += baseBump * linkedMul;
        reasons.push(
          `matches weak topic "${b.topic}"${b.linked ? " (curriculum-linked)" : ""}`
        );
      }
    }

    // 3) Concept-entry bump --------------------------------------------------
    const conceptBumps = mi.chunkIdConceptBumps.get(chunk.id);
    if (conceptBumps && conceptBumps.length > 0) {
      for (const b of conceptBumps) {
        const bump = b.linked ? bag.conceptBumpLinked : bag.conceptBumpUnlinked;
        score += bump;
        reasons.push(`defines concept "${b.concept}"`);
      }
    }

    // 4) Text-level fallback for legacy chunks with no chunkId provenance ---
    if (topicBumps === undefined) {
      for (const hint of normalizedTopicHints) {
        if (lower.includes(hint) || section.includes(hint)) {
          score += bag.textFallbackTopic;
          reasons.push(`text mentions weak topic "${hint}"`);
          break;
        }
      }
    }
    if (conceptBumps === undefined) {
      for (const hint of normalizedConceptHints) {
        if (lower.includes(hint)) {
          score += bag.textFallbackConcept;
          reasons.push(`text mentions concept "${hint}"`);
          break;
        }
      }
    }

    // 5) Chunk-shape preference ----------------------------------------------
    const labelLower = (chunk.semanticLabel ?? "").toLowerCase();
    if (labelLower && preferLabels.length > 0) {
      for (const want of preferLabels) {
        if (labelLower.includes(want.toLowerCase())) {
          score += bag.shapePreferBump;
          reasons.push(`shape: ${want}`);
          break;
        }
      }
    }

    // 6) Material quality multiplier (only when there's a signal) ------------
    if (score > 0) {
      const quality = mi.qualityScore ?? 0.5;
      const qualityMul = bag.qualityBase + quality * bag.qualityRange;
      score *= qualityMul;
      if (mi.studyPriority === "HIGH") {
        score *= bag.highPriorityMul;
        reasons.push("high-priority material");
      }
    }

    // Surface the strongest topic (or concept) that caused this chunk to
    // rank, so student-facing citation UIs can label the snippet with the
    // topic rather than the raw material title.
    const matchedTopic =
      topicBumps && topicBumps.length > 0
        ? topicBumps[0].topic
        : conceptBumps && conceptBumps.length > 0
          ? conceptBumps[0].concept
          : null;

    scored.push({
      id: chunk.id,
      materialId: chunk.materialId,
      materialTitle: mi.title,
      text,
      chunkIndex: chunk.chunkIndex,
      pageNumber: chunk.pageNumber,
      sectionTitle: chunk.sectionTitle,
      // Stash the raw signal score in relevanceScore for now; the
      // post-loop pass below normalizes + blends with cosine to produce
      // the final score.
      relevanceScore: score,
      matchReasons: reasons,
      materialQuality: mi.qualityScore,
      semanticLabel: chunk.semanticLabel,
      topicImportance:
        (topicBumps?.[0]?.importance as "HIGH" | "MEDIUM" | "LOW" | undefined) ?? null,
      matchedTopic,
    });
  }

  // Phase 12b — cosine blend. Best-effort: if embedding fails or the table
  // hasn't been backfilled for any of these chunks, the map stays empty and
  // betaCosine * 0 = 0, leaving the signal score in charge.
  let cosineByChunkId = new Map<string, number>();
  if (bag.betaCosine > 0 && queryText.length > 0 && scored.length > 0) {
    cosineByChunkId = await fetchChunkCosineMap(
      queryText,
      scored.map((s) => s.id),
    );
  }

  // Normalize signal to [0, 1] across the retrieval set so it's comparable
  // to cosine. With alpha=1, beta=0 (DEFAULT_WEIGHTS) ranking is preserved
  // because normalization is monotonic in the raw signal.
  let maxSignal = 0;
  for (const s of scored) if (s.relevanceScore > maxSignal) maxSignal = s.relevanceScore;
  const denom = Math.max(maxSignal, 1e-9);
  for (const s of scored) {
    const normalizedSignal = s.relevanceScore / denom;
    const rawCos = cosineByChunkId.get(s.id) ?? 0;
    const cosine = rawCos >= bag.minSimilarity ? rawCos : 0;
    s.relevanceScore = bag.alphaSignal * normalizedSignal + bag.betaCosine * cosine;
    if (cosine > 0 && bag.betaCosine > 0) {
      s.matchReasons.push(`semantic match (cosine ${cosine.toFixed(3)})`);
    }
  }

  scored.sort((a, b) => b.relevanceScore - a.relevanceScore);

  const matched = scored.filter((s) => s.relevanceScore > 0);

  if (matched.length >= topK) return matched.slice(0, topK);

  // If we don't have enough signal-bearing chunks and caller allows it, pad
  // with top-of-material chunks to keep generation from going context-starved.
  if (!includeUnmatched) return matched;

  const matchedIds = new Set(matched.map((m) => m.id));
  const padding = scored
    .filter((s) => !matchedIds.has(s.id))
    .slice(0, topK - matched.length)
    .map((s) => ({
      ...s,
      relevanceScore: bag.paddingScore,
      matchReasons: [...s.matchReasons, "padding"],
    }));

  return [...matched, ...padding];
}

/**
 * Phase 12b helper — fetch cosine similarity for `chunkIds` against the
 * embedding of `query`. Returns an empty map on any failure (embed
 * unavailable, pgvector query fails, no chunks have embeddings).
 *
 * Mirrors the SQL shape used by `retrieveChunksSemantic` but restricted to
 * a known chunk-id set so we don't pay for a top-K scan over the whole
 * course corpus when callers already filtered to specific materials.
 */
async function fetchChunkCosineMap(
  query: string,
  chunkIds: string[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (chunkIds.length === 0) return out;
  const queryVec = await embedText(query);
  if (!queryVec) return out;
  const lit = vectorLiteral(queryVec);
  try {
    const rows = await db.$queryRawUnsafe<Array<{ id: string; similarity: number }>>(
      `SELECT id, (1 - (embedding <=> $1::vector)) AS similarity
       FROM "material_chunks"
       WHERE id = ANY($2::text[]) AND embedding IS NOT NULL`,
      lit,
      chunkIds,
    );
    for (const r of rows) {
      if (Number.isFinite(r.similarity)) out.set(r.id, r.similarity);
    }
  } catch (err) {
    logger.warn("retrieveChunks: cosine fetch failed; falling back to signal-only", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
  return out;
}

// ── Context assembly ───────────────────────────────────────────────────────

/**
 * Build the source-context string that gets embedded in generation prompts.
 * Each chunk is tagged with a `{{CHUNK:<id>}}` marker so downstream generators
 * can cite a specific chunk back and we can wire sourceMaterialChunkId on
 * persisted questions / missions.
 */
export function buildSourceContext(chunks: RetrievedChunk[], maxTokens = 12000): string {
  const parts: string[] = [];
  let tokenCount = 0;

  const byMaterial = new Map<string, RetrievedChunk[]>();
  for (const chunk of chunks) {
    const list = byMaterial.get(chunk.materialId) ?? [];
    list.push(chunk);
    byMaterial.set(chunk.materialId, list);
  }

  for (const [, materialChunks] of byMaterial) {
    const title = materialChunks[0].materialTitle;
    let materialSection = `\n--- SOURCE: ${title} ---\n`;

    for (const chunk of materialChunks) {
      const prefix = chunk.sectionTitle ? `[${chunk.sectionTitle}] ` : "";
      const pageRef = chunk.pageNumber ? ` (page ${chunk.pageNumber})` : "";
      // Emit a chunk ID marker so generators can cite it back.
      const idRef = ` {{CHUNK:${chunk.id}}}`;
      const entry = `${prefix}${chunk.text}${pageRef}${idRef}\n`;

      const entryTokens = Math.ceil(entry.length / 4);
      if (tokenCount + entryTokens > maxTokens) break;

      materialSection += entry;
      tokenCount += entryTokens;
    }

    parts.push(materialSection);
    if (tokenCount >= maxTokens) break;
  }

  return parts.join("\n");
}

// ── Coverage analysis ──────────────────────────────────────────────────────

export function analyzeCoverage(
  chunks: RetrievedChunk[],
  topics: string[]
): { level: "HIGH" | "MEDIUM" | "LOW"; coveredTopics: string[]; uncoveredTopics: string[] } {
  if (chunks.length === 0) {
    return { level: "LOW", coveredTopics: [], uncoveredTopics: topics };
  }

  const allText = chunks.map((c) => c.text.toLowerCase()).join(" ");
  const coveredTopics: string[] = [];
  const uncoveredTopics: string[] = [];

  for (const topic of topics) {
    const terms = topic.toLowerCase().split(/\s+/);
    const found = terms.some((t) => t.length > 3 && allText.includes(t));
    if (found) {
      coveredTopics.push(topic);
    } else {
      uncoveredTopics.push(topic);
    }
  }

  const ratio = topics.length > 0 ? coveredTopics.length / topics.length : 0;
  const level = ratio >= 0.8 ? "HIGH" : ratio >= 0.5 ? "MEDIUM" : "LOW";

  return { level, coveredTopics, uncoveredTopics };
}

// ── Internal helpers ───────────────────────────────────────────────────────

function normalize(s: string): string {
  return s.trim().toLowerCase();
}

function tokenize(query: string): string[] {
  if (!query) return [];
  return query
    .toLowerCase()
    .replace(/[^\w\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2);
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * MaterialTopicEntry.sourceChunks is historically a Json column. The old
 * analysis pipeline accidentally populated it with subtopic *strings*; the
 * new pipeline stores `{ id: string, section: string|null }[]`. We accept
 * both shapes so re-analysis isn't required for v2 to work.
 */
function extractChunkIds(sourceChunks: unknown): string[] {
  if (!sourceChunks) return [];
  if (Array.isArray(sourceChunks)) {
    const ids: string[] = [];
    for (const item of sourceChunks) {
      if (typeof item === "string") {
        // Only accept items that look like cuids (avoid subtopic names).
        if (/^[a-z0-9]{20,}$/i.test(item)) ids.push(item);
      } else if (item && typeof item === "object" && "id" in item) {
        const rec = item as { id?: unknown };
        if (typeof rec.id === "string") ids.push(rec.id);
      }
    }
    return ids;
  }
  return [];
}

/**
 * Parse `{{CHUNK:<id>}}` markers out of a string returned by an LLM. Used by
 * generation pipelines to pull the exact chunk the model cited back into its
 * output.
 */
export function extractCitedChunkIds(text: string | null | undefined): string[] {
  if (!text) return [];
  const out = new Set<string>();
  const re = /\{\{\s*CHUNK\s*:\s*([a-z0-9]{20,})\s*\}\}/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    out.add(m[1]);
  }
  return Array.from(out);
}

// ───────────────────────────────────────────────────────────────────────────
//  Phase 4 — semantic retrieval (pgvector)
//  ─────────────────
//  Adjacent helper to retrieveChunks(). Pure cosine-similarity over chunks
//  whose embedding column has been backfilled. Caller opts in by importing
//  retrieveChunksSemantic() directly. Returns `RetrievedChunk[]` so it
//  drops into the same downstream code path as the v2 pipeline.
//
//  The two helpers are intentionally separate during the cutover window
//  so a pgvector hiccup never breaks the existing flow. Once the
//  backfill is complete and recall benchmarks beat the v2 baseline,
//  retrieveChunks() will start blending cosine into its v2 score.
// ───────────────────────────────────────────────────────────────────────────

export interface SemanticRetrievalOptions {
  query: string;
  /** Limit search to these materials. Empty = entire course / corpus. */
  materialIds?: string[];
  /** Max chunks to return. */
  topK?: number;
  /** Lower bound on cosine similarity. Below this, the chunk is dropped
   *  even if it would otherwise rank in the top-k. */
  minSimilarity?: number;
  /** Audience filter. "student" excludes professor-only materials. */
  audience?: "student" | "professor";
}

/**
 * Pure semantic retrieval. Returns null when the query can't be embedded
 * or when no chunks have embeddings yet — caller falls back to v2.
 */
export async function retrieveChunksSemantic(
  options: SemanticRetrievalOptions,
): Promise<RetrievedChunk[] | null> {
  const {
    query,
    materialIds,
    topK = 8,
    minSimilarity = 0.2,
    audience = "professor",
  } = options;

  const queryVec = await embedText(query);
  if (!queryVec) return null;

  const lit = vectorLiteral(queryVec);
  // pgvector cosine distance: 1 - cosine_similarity. Order ASC.
  // The `embedding IS NOT NULL` filter dodges legacy rows mid-backfill.
  const filterByMat =
    materialIds && materialIds.length > 0
      ? `AND mc."materialId" = ANY($2::text[])`
      : "";
  const studentAudience = audience === "student";
  const studentFilter = studentAudience ? `AND m."studentUse" = TRUE` : "";

  const sql = `
    SELECT
      mc."id"            AS id,
      mc."materialId"    AS "materialId",
      m."title"          AS "materialTitle",
      mc."text"          AS text,
      mc."chunkIndex"    AS "chunkIndex",
      mc."pageNumber"    AS "pageNumber",
      mc."sectionTitle"  AS "sectionTitle",
      mc."semanticLabel" AS "semanticLabel",
      m."qualityScore"   AS "materialQuality",
      (1 - (mc."embedding" <=> $1::vector)) AS similarity
    FROM "material_chunks" mc
    JOIN "materials" m ON m."id" = mc."materialId"
    WHERE mc."embedding" IS NOT NULL
      ${filterByMat}
      ${studentFilter}
    ORDER BY mc."embedding" <=> $1::vector ASC
    LIMIT ${Math.max(1, Math.min(50, topK))}
  `;

  let rows: Array<{
    id: string;
    materialId: string;
    materialTitle: string;
    text: string;
    chunkIndex: number;
    pageNumber: number | null;
    sectionTitle: string | null;
    semanticLabel: string | null;
    materialQuality: number | null;
    similarity: number;
  }> = [];

  try {
    rows =
      materialIds && materialIds.length > 0
        ? await db.$queryRawUnsafe(sql, lit, materialIds)
        : await db.$queryRawUnsafe(sql, lit);
  } catch (err) {
    logger.warn("retrieveChunksSemantic: query failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }

  if (rows.length === 0) return [];

  return rows
    .filter((r) => Number.isFinite(r.similarity) && r.similarity >= minSimilarity)
    .map((r) => ({
      id: r.id,
      materialId: r.materialId,
      materialTitle: r.materialTitle,
      text: r.text,
      chunkIndex: r.chunkIndex,
      pageNumber: r.pageNumber,
      sectionTitle: r.sectionTitle,
      relevanceScore: r.similarity,
      matchReasons: [
        `semantic match (cosine ${r.similarity.toFixed(3)})`,
      ],
      materialQuality: r.materialQuality,
      semanticLabel: r.semanticLabel,
    }));
}
