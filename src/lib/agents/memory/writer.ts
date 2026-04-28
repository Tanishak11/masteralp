import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { AgentMemoryType } from "@/generated/prisma/client";
import { invalidatePathPlanCache } from "@/lib/agents/path-planner-runner";
import {
  cosineSimilarity,
  embedAndPersistNow,
  embedText,
  readEmbeddings,
} from "@/lib/services/embeddings";

const MAX_CONTENT_CHARS = 280;

/**
 * Minimum cosine similarity between an existing memory and a candidate
 * to count as a duplicate. Calibrated against the substring threshold
 * the legacy dedup used: ≈0.92 captures paraphrases ("loves analogies"
 * vs. "best learns through analogies") without merging adjacent but
 * distinct facts ("loves analogies" vs. "loves worked examples").
 */
const SEMANTIC_DEDUP_THRESHOLD = 0.92;

/**
 * For global memories (courseId === null) we'd need to invalidate every
 * course-scoped cache for this student. Cheap query, so just do it.
 */
async function invalidateForMemoryWrite(
  studentId: string,
  courseId: string | null,
): Promise<void> {
  if (courseId) {
    await invalidatePathPlanCache(studentId, courseId);
    return;
  }
  const enrollments = await db.enrollment.findMany({
    where: { studentId },
    select: { courseId: true },
  });
  await Promise.all(
    enrollments.map((e) => invalidatePathPlanCache(studentId, e.courseId)),
  );
}

/**
 * Write a new memory entry. Phase 4 dedup:
 *   1. Embed the candidate content via text-embedding-3-small.
 *   2. Compare against existing memories' embeddings (cosine ≥ 0.92 ⇒
 *      duplicate).
 *   3. Fallback to legacy bidirectional substring match for entries
 *      that don't have embeddings yet (legacy rows mid-backfill, or
 *      when the embedding API throws).
 *
 * Behavior is otherwise unchanged from MVP: longer wording wins on
 * merge, confidence becomes the max, evidence ids are replaced with
 * the new write's. After a fresh row is created we embed-and-persist
 * synchronously so the next dedup round sees its vector.
 */
export async function writeMemory(opts: {
  studentId: string;
  courseId: string | null;
  type: AgentMemoryType;
  content: string;
  source: string;
  confidence?: number;
  evidenceEventIds?: string[];
}): Promise<{ id: string; created: boolean }> {
  const content = opts.content.trim().slice(0, MAX_CONTENT_CHARS);
  if (content.length === 0) {
    throw new Error("Memory content is empty");
  }

  const existing = await db.agentMemory.findMany({
    where: {
      studentId: opts.studentId,
      courseId: opts.courseId,
      type: opts.type,
      deletedAt: null,
    },
    select: { id: true, content: true, confidence: true },
  });

  const dup = await findDuplicate(content, existing);

  if (dup) {
    const winner =
      content.length >= dup.existing.content.length
        ? content
        : dup.existing.content;
    const confidence = Math.max(
      opts.confidence ?? 0.7,
      dup.existing.confidence,
    );
    await db.agentMemory.update({
      where: { id: dup.existing.id },
      data: {
        content: winner,
        confidence,
        source: opts.source,
        evidenceEventIds: opts.evidenceEventIds ?? [],
      },
    });
    // If the merge changed the wording, re-embed to keep the vector
    // aligned with the canonical content. Best-effort.
    if (winner !== dup.existing.content) {
      void embedAndPersistNow({
        refType: "AgentMemory",
        refId: dup.existing.id,
        text: winner,
      });
    }
    await invalidateForMemoryWrite(opts.studentId, opts.courseId);
    logger.info("memory dedup hit", {
      studentId: opts.studentId,
      courseId: opts.courseId,
      type: opts.type,
      strategy: dup.strategy,
      cosine: dup.cosine ?? null,
    });
    return { id: dup.existing.id, created: false };
  }

  const created = await db.agentMemory.create({
    data: {
      studentId: opts.studentId,
      courseId: opts.courseId,
      type: opts.type,
      content,
      source: opts.source,
      confidence: opts.confidence ?? 0.7,
      evidenceEventIds: opts.evidenceEventIds ?? [],
    },
    select: { id: true },
  });
  // Embed-and-persist for the new row so future dedups can use it.
  // Best-effort; never throws — the row is already committed.
  void embedAndPersistNow({
    refType: "AgentMemory",
    refId: created.id,
    text: content,
  });
  await invalidateForMemoryWrite(opts.studentId, opts.courseId);
  return { id: created.id, created: true };
}

/**
 * Two-tier dedup. Phase 4 prefers embedding-based cosine similarity;
 * falls back to the legacy substring rule when (a) the candidate can't
 * be embedded or (b) all existing rows are pre-embedding.
 *
 * Returns the hit + which strategy fired, for /ops visibility.
 */
type ExistingMemory = { id: string; content: string; confidence: number };
type DedupHit = {
  existing: ExistingMemory;
  strategy: "semantic" | "substring";
  cosine?: number;
};

async function findDuplicate(
  candidate: string,
  existing: ExistingMemory[],
): Promise<DedupHit | null> {
  if (existing.length === 0) return null;

  const candidateVec = await embedText(candidate);
  if (candidateVec) {
    // Look up embeddings for existing rows in one round-trip.
    const existingVecs = await readEmbeddings({
      refType: "AgentMemory",
      refIds: existing.map((e) => e.id),
    });
    let best: { row: ExistingMemory; cos: number } | null = null;
    for (const row of existing) {
      const v = existingVecs.get(row.id);
      if (!v) continue;
      const cos = cosineSimilarity(candidateVec, v);
      if (!best || cos > best.cos) best = { row, cos };
    }
    if (best && best.cos >= SEMANTIC_DEDUP_THRESHOLD) {
      return { existing: best.row, strategy: "semantic", cosine: best.cos };
    }
    // No semantic hit — fall through to substring on rows without
    // embeddings, so legacy rows still merge while backfill catches up.
  }

  const lower = candidate.toLowerCase();
  const sub = existing.find(
    (e) =>
      lower.includes(e.content.toLowerCase()) ||
      e.content.toLowerCase().includes(lower),
  );
  return sub ? { existing: sub, strategy: "substring" } : null;
}

/**
 * Soft-delete a memory entry. Used by the student-facing "What Atlas knows"
 * panel and by agent eviction logic when a memory has been contradicted.
 * The row is preserved so the writer's dedup catches it and we don't
 * immediately re-derive the same fact.
 */
export async function softDeleteMemory(opts: {
  id: string;
  studentId: string;
}): Promise<boolean> {
  const target = await db.agentMemory.findFirst({
    where: { id: opts.id, studentId: opts.studentId, deletedAt: null },
    select: { courseId: true },
  });
  const result = await db.agentMemory.updateMany({
    where: { id: opts.id, studentId: opts.studentId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  if (result.count > 0 && target) {
    await invalidateForMemoryWrite(opts.studentId, target.courseId);
  }
  return result.count > 0;
}

/**
 * Edit a memory's content. Same studentId guard as soft-delete to prevent
 * cross-account writes.
 */
export async function updateMemoryContent(opts: {
  id: string;
  studentId: string;
  content: string;
}): Promise<boolean> {
  const content = opts.content.trim().slice(0, MAX_CONTENT_CHARS);
  if (content.length === 0) return false;
  const target = await db.agentMemory.findFirst({
    where: { id: opts.id, studentId: opts.studentId, deletedAt: null },
    select: { courseId: true },
  });
  const result = await db.agentMemory.updateMany({
    where: { id: opts.id, studentId: opts.studentId, deletedAt: null },
    data: { content, source: "student-edit" },
  });
  if (result.count > 0 && target) {
    await invalidateForMemoryWrite(opts.studentId, target.courseId);
  }
  return result.count > 0;
}
