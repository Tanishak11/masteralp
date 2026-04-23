import { db } from "@/lib/db";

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
          score += 2 * idf;
          reasons.push(`section title matches "${term}"`);
        }
      }

      if (queryText && lower.includes(queryText.toLowerCase())) {
        score += queryTerms.length * 4;
        reasons.push("contains exact query phrase");
      }
    }

    // 2) Topic-entry bump (chunk is provenance for a weak-topic match) -------
    const topicBumps = mi.chunkIdTopicBumps.get(chunk.id);
    if (topicBumps && topicBumps.length > 0) {
      for (const b of topicBumps) {
        const baseBump =
          b.importance === "HIGH" ? 4.5 : b.importance === "MEDIUM" ? 3.2 : 2.2;
        const linkedMul = b.linked ? 1.4 : 1.0;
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
        const bump = b.linked ? 3.0 : 2.0;
        score += bump;
        reasons.push(`defines concept "${b.concept}"`);
      }
    }

    // 4) Text-level fallback for legacy chunks with no chunkId provenance ---
    if (topicBumps === undefined) {
      for (const hint of normalizedTopicHints) {
        if (lower.includes(hint) || section.includes(hint)) {
          score += 1.6;
          reasons.push(`text mentions weak topic "${hint}"`);
          break;
        }
      }
    }
    if (conceptBumps === undefined) {
      for (const hint of normalizedConceptHints) {
        if (lower.includes(hint)) {
          score += 1.2;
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
          score += 1.5;
          reasons.push(`shape: ${want}`);
          break;
        }
      }
    }

    // 6) Material quality multiplier (only when there's a signal) ------------
    if (score > 0) {
      const quality = mi.qualityScore ?? 0.5;
      const qualityMul = 0.85 + quality * 0.3; // range: 0.85 – 1.15
      score *= qualityMul;
      if (mi.studyPriority === "HIGH") {
        score *= 1.12;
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
      relevanceScore: score,
      matchReasons: reasons,
      materialQuality: mi.qualityScore,
      semanticLabel: chunk.semanticLabel,
      topicImportance:
        (topicBumps?.[0]?.importance as "HIGH" | "MEDIUM" | "LOW" | undefined) ?? null,
      matchedTopic,
    });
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
    .map((s) => ({ ...s, relevanceScore: 0.1, matchReasons: [...s.matchReasons, "padding"] }));

  return [...matched, ...padding];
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
