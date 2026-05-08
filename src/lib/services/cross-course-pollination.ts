/**
 * Phase 25 — Cross-Course Pollination (stub).
 *
 * The full design uses cosine similarity over Concept embeddings to
 * propose adoption from well-stocked courses on the platform: "CS 50
 * has 23 questions on Big-O. Adopt?". One-click would write attributed
 * copies into the target course's bank.
 *
 * Concept embeddings aren't live yet (only MaterialChunk and
 * AgentMemory have embedding columns at this point), so the
 * findAdoptableConcepts function returns [] and the adoption tab in the
 * review queue renders an empty state. When the concept-embedding
 * column ships, swap this implementation for a real cosine query.
 */

import { db } from "@/lib/db";

export type AdoptionCandidate = {
  sourceCourseId: string;
  sourceCourseTitle: string;
  sourceConceptId: string;
  sourceConceptName: string;
  targetConceptId: string;
  targetConceptName: string;
  similarityScore: number;
  approvedQuestionCount: number;
};

export async function findAdoptableConcepts(
  _courseId: string,
): Promise<AdoptionCandidate[]> {
  // STUB. See header comment.
  return [];
}

export async function adoptConcept(args: {
  sourceCourseId: string;
  sourceConceptId: string;
  targetCourseId: string;
  targetConceptId: string;
  professorUserId: string;
}): Promise<{ adoptedQuestionCount: number }> {
  // STUB. Block direct calls until concept embeddings + provenance
  // attribution are wired in a follow-up.
  void args;
  await db.$queryRaw`SELECT 1`; // keep the import shape
  throw new Error(
    "Cross-course adoption requires concept embeddings; deferred to a follow-up.",
  );
}
