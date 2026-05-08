/**
 * Phase 14 — concept-matching for incoming transcript chunks.
 *
 * Embeds the chunk text via `embedText()` and finds the closest
 * `MaterialChunk.embedding` for the course. The matched chunk maps
 * back to the course's `Concept` via the chunk's parent material's
 * concept tags (when present) or via its `semanticLabel`. Returns
 * `null` for both fields when no useful match exists (very short
 * chunks, embedding failure, no calibrated materials yet).
 *
 * Cost: one OpenAI embedding call per chunk (~$0.00001).
 */

import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { embedText, vectorLiteral } from "@/lib/services/embeddings";

export interface ConceptMatchResult {
  conceptId: string | null;
  conceptScore: number | null; // cosine similarity 0..1
}

const MIN_TEXT_LENGTH = 12;
const TOP_K_CHUNKS = 5;

export async function matchChunkToConcept(args: {
  courseId: string;
  text: string;
}): Promise<ConceptMatchResult> {
  const cleaned = args.text.trim();
  if (cleaned.length < MIN_TEXT_LENGTH) {
    return { conceptId: null, conceptScore: null };
  }

  const vec = await embedText(cleaned);
  if (!vec) {
    return { conceptId: null, conceptScore: null };
  }

  // Find the top-K closest material chunks within this course. We
  // measure cosine *similarity* via `1 - (embedding <=> $vec)` — pgvector
  // exposes the cosine distance operator, and similarity = 1 - distance.
  const rows = await db.$queryRaw<
    {
      chunkId: string;
      materialId: string;
      similarity: number;
    }[]
  >(Prisma.sql`
    SELECT
      mc.id              AS "chunkId",
      mc."materialId"    AS "materialId",
      1 - (mc.embedding <=> ${vectorLiteral(vec)}::vector) AS similarity
    FROM material_chunks mc
    JOIN materials m ON m.id = mc."materialId"
    WHERE m."courseId" = ${args.courseId}
      AND mc.embedding IS NOT NULL
    ORDER BY mc.embedding <=> ${vectorLiteral(vec)}::vector
    LIMIT ${TOP_K_CHUNKS}
  `);

  if (rows.length === 0) {
    return { conceptId: null, conceptScore: null };
  }

  const top = rows[0];

  // Resolve the material → concept(s). Questions are tagged to concepts
  // via QuestionConcept, but materials don't have a direct concept link;
  // instead we read the per-question rollup for any question whose
  // sourceMaterialChunkId matches our top chunk.
  const sourcedQuestion = await db.question.findFirst({
    where: { sourceMaterialChunkId: top.chunkId },
    select: { concepts: { select: { conceptId: true } } },
  });
  const conceptId = sourcedQuestion?.concepts[0]?.conceptId ?? null;

  return {
    conceptId,
    conceptScore: top.similarity,
  };
}
