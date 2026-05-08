import OpenAI from "openai";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { trackAIUsage } from "@/lib/services/ai-usage-tracker";

/**
 * Embeddings service — Phase 4 of the Adaptive Learning Director.
 *
 * Responsibilities:
 *   1. Embed text via OpenAI text-embedding-3-small (1536-dim).
 *   2. Persist embeddings to pgvector columns via raw SQL — Prisma's
 *      Unsupported() type prevents it from doing this for us.
 *   3. Provide cosine-similarity helpers for downstream callers
 *      (memory dedup, retrieval, find_similar_past_mistakes tool).
 *   4. Manage the EmbeddingJob queue for async backfill of legacy rows.
 *
 * Cost budget: text-embedding-3-small is ~$0.02 / 1M tokens. A typical
 * chunk (~500 tokens) costs $0.00001. A 50k-chunk corpus = $0.50 to
 * backfill. Negligible.
 *
 * Failure mode: any embedding call that throws OR returns a non-1536-dim
 * vector is logged and the caller falls back to legacy behavior (substring
 * dedup / TF-IDF retrieval). No production path is *blocked* on
 * embeddings being available.
 */

export const EMBEDDING_MODEL = "text-embedding-3-small";
export const EMBEDDING_DIM = 1536;

let _openai: OpenAI | null = null;
function getClient(): OpenAI {
  if (_openai) return _openai;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is required for embeddings service");
  }
  _openai = new OpenAI({ apiKey });
  return _openai;
}

/**
 * Embed a single string. Returns the 1536-dim vector or null on any
 * failure (logged; caller decides whether to retry or fall back).
 */
export async function embedText(text: string): Promise<number[] | null> {
  const trimmed = text.trim().slice(0, 8000);
  if (!trimmed) return null;
  const t0 = Date.now();
  try {
    const res = await getClient().embeddings.create({
      model: EMBEDDING_MODEL,
      input: trimmed,
    });
    const vec = res.data[0]?.embedding;
    if (!Array.isArray(vec) || vec.length !== EMBEDDING_DIM) {
      logger.warn("embedText: unexpected vector shape", {
        len: Array.isArray(vec) ? vec.length : null,
      });
      return null;
    }
    void trackAIUsage({
      provider: "openai",
      model: EMBEDDING_MODEL,
      inputTokens: res.usage?.prompt_tokens ?? estimateTokens(trimmed),
      outputTokens: 0,
      feature: "embedding",
      latencyMs: Date.now() - t0,
      success: true,
    });
    return vec;
  } catch (err) {
    logger.warn("embedText: failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    void trackAIUsage({
      provider: "openai",
      model: EMBEDDING_MODEL,
      inputTokens: estimateTokens(trimmed),
      outputTokens: 0,
      feature: "embedding",
      latencyMs: Date.now() - t0,
      success: false,
      errorMessage: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/**
 * Embed multiple strings in one round-trip. OpenAI accepts up to 2048
 * inputs per call; we cap at 100 to keep individual calls fast.
 */
export async function embedTextBatch(
  inputs: string[],
): Promise<(number[] | null)[]> {
  if (inputs.length === 0) return [];
  const trimmed = inputs.map((t) => t.trim().slice(0, 8000));
  const out: (number[] | null)[] = new Array(trimmed.length).fill(null);
  const BATCH = 100;
  for (let i = 0; i < trimmed.length; i += BATCH) {
    const slice = trimmed.slice(i, i + BATCH);
    const idx = i;
    const t0 = Date.now();
    try {
      const res = await getClient().embeddings.create({
        model: EMBEDDING_MODEL,
        input: slice,
      });
      res.data.forEach((d, k) => {
        const vec = d.embedding;
        if (Array.isArray(vec) && vec.length === EMBEDDING_DIM) {
          out[idx + k] = vec;
        }
      });
      void trackAIUsage({
        provider: "openai",
        model: EMBEDDING_MODEL,
        inputTokens:
          res.usage?.prompt_tokens ??
          slice.reduce((acc, s) => acc + estimateTokens(s), 0),
        outputTokens: 0,
        feature: "embedding-batch",
        latencyMs: Date.now() - t0,
        success: true,
      });
    } catch (err) {
      logger.warn("embedTextBatch: batch failed", {
        offset: i,
        size: slice.length,
        error: err instanceof Error ? err.message : String(err),
      });
      void trackAIUsage({
        provider: "openai",
        model: EMBEDDING_MODEL,
        inputTokens: slice.reduce((acc, s) => acc + estimateTokens(s), 0),
        outputTokens: 0,
        feature: "embedding-batch",
        latencyMs: Date.now() - t0,
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return out;
}

/**
 * Cosine similarity in [-1, 1]. Both vectors must be the same length.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/**
 * Format a number[] for direct insertion into pgvector. The literal
 * format is `[1.0,2.0,3.0]`. We avoid relying on Postgres array <->
 * vector casts so the same string works regardless of session settings.
 */
export function vectorLiteral(vec: number[]): string {
  // Trim to 6 decimals — vector(1536) stores float4, more precision is
  // lost anyway and shorter strings are noticeably faster to parse.
  return `[${vec.map((x) => x.toFixed(6)).join(",")}]`;
}

/**
 * Persist an embedding to a target table. Validated `refType` so an
 * accidental string never lets a bug write to the wrong column.
 *
 * Phase 15 added "UniversalConcept" — note the `universal_concepts` table
 * has no `embeddedAt` column (the row's `createdAt` is sufficient since
 * the embedding is written synchronously at insert time), so its UPDATE
 * shape is slightly different.
 */
export async function persistEmbedding(args: {
  refType: "MaterialChunk" | "AgentMemory" | "UniversalConcept";
  refId: string;
  vector: number[];
}): Promise<void> {
  const { refType, refId, vector } = args;
  if (vector.length !== EMBEDDING_DIM) {
    throw new Error(
      `persistEmbedding: vector length ${vector.length} !== ${EMBEDDING_DIM}`,
    );
  }
  const lit = vectorLiteral(vector);
  if (refType === "MaterialChunk") {
    await db.$executeRawUnsafe(
      `UPDATE "material_chunks" SET "embedding" = $1::vector, "embeddedAt" = NOW() WHERE "id" = $2`,
      lit,
      refId,
    );
  } else if (refType === "AgentMemory") {
    await db.$executeRawUnsafe(
      `UPDATE "agent_memory" SET "embedding" = $1::vector, "embeddedAt" = NOW() WHERE "id" = $2`,
      lit,
      refId,
    );
  } else if (refType === "UniversalConcept") {
    await db.$executeRawUnsafe(
      `UPDATE "universal_concepts" SET "embedding" = $1::vector WHERE "id" = $2`,
      lit,
      refId,
    );
  }
}

function tableForRefType(
  refType: "MaterialChunk" | "AgentMemory" | "UniversalConcept",
): string {
  switch (refType) {
    case "MaterialChunk":
      return "material_chunks";
    case "AgentMemory":
      return "agent_memory";
    case "UniversalConcept":
      return "universal_concepts";
  }
}

/**
 * Read an embedding back as number[]. Returns null when the row exists
 * but has no embedding yet, or when the row doesn't exist. Used by the
 * memory writer to compare new content against existing rows.
 */
export async function readEmbedding(args: {
  refType: "MaterialChunk" | "AgentMemory" | "UniversalConcept";
  refId: string;
}): Promise<number[] | null> {
  const table = tableForRefType(args.refType);
  const rows = await db.$queryRawUnsafe<Array<{ embedding: string | null }>>(
    `SELECT "embedding"::text AS embedding FROM "${table}" WHERE "id" = $1`,
    args.refId,
  );
  const raw = rows[0]?.embedding;
  return parseVectorLiteral(raw);
}

/**
 * Read embeddings for many ids in one round-trip. Returns a map
 * { id -> vector | null } so the caller can correlate.
 */
export async function readEmbeddings(args: {
  refType: "MaterialChunk" | "AgentMemory" | "UniversalConcept";
  refIds: string[];
}): Promise<Map<string, number[] | null>> {
  const out = new Map<string, number[] | null>();
  if (args.refIds.length === 0) return out;
  const table = tableForRefType(args.refType);
  const rows = await db.$queryRawUnsafe<
    Array<{ id: string; embedding: string | null }>
  >(
    `SELECT "id", "embedding"::text AS embedding FROM "${table}" WHERE "id" = ANY($1::text[])`,
    args.refIds,
  );
  for (const r of rows) {
    out.set(r.id, parseVectorLiteral(r.embedding));
  }
  return out;
}

/**
 * Parse a pgvector text representation back to number[]. Tolerates the
 * `[a,b,c]` and `(a,b,c)` formats Postgres can emit. Returns null when
 * the input is null or unparseable.
 */
function parseVectorLiteral(raw: string | null | undefined): number[] | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const inner = trimmed.startsWith("[")
    ? trimmed.slice(1, -1)
    : trimmed.startsWith("(")
      ? trimmed.slice(1, -1)
      : trimmed;
  if (!inner) return null;
  const parts = inner.split(",");
  const vec = parts.map((p) => Number(p));
  if (vec.length !== EMBEDDING_DIM || vec.some((n) => !Number.isFinite(n))) {
    return null;
  }
  return vec;
}

/**
 * Enqueue an embedding job. Idempotent — if a PENDING job already
 * exists for the (refType, refId) pair, this is a no-op.
 */
export async function enqueueEmbeddingJob(args: {
  refType: "MaterialChunk" | "AgentMemory";
  refId: string;
}): Promise<void> {
  try {
    await db.embeddingJob.upsert({
      where: {
        refType_refId_status: {
          refType: args.refType,
          refId: args.refId,
          status: "PENDING",
        },
      },
      create: {
        refType: args.refType,
        refId: args.refId,
        status: "PENDING",
      },
      update: {},
    });
  } catch (err) {
    logger.warn("enqueueEmbeddingJob: upsert failed", {
      refType: args.refType,
      refId: args.refId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Embed-on-write helper: synchronously embed a single text and persist
 * the vector. Used by callers that want the embedding available
 * immediately (e.g. the memory writer when checking for dedup against
 * the row it just upserted). Falls back silently — never throws —
 * because every caller has a non-embedding path.
 */
export async function embedAndPersistNow(args: {
  refType: "MaterialChunk" | "AgentMemory";
  refId: string;
  text: string;
}): Promise<number[] | null> {
  const vec = await embedText(args.text);
  if (!vec) return null;
  try {
    await persistEmbedding({
      refType: args.refType,
      refId: args.refId,
      vector: vec,
    });
  } catch (err) {
    logger.warn("embedAndPersistNow: persist failed", {
      refType: args.refType,
      refId: args.refId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
  return vec;
}

/**
 * Quick-and-dirty token estimate for cost telemetry. Real tiktoken is
 * overkill for embeddings tracking — averages within ±20% of the
 * actual token count over our typical inputs.
 */
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
