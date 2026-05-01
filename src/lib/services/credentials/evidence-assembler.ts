/**
 * Phase 16 — evidence assembler.
 *
 * Pulls all the audit-trail data needed to assemble the
 * `CredentialEvidence` blob: per-course KnowledgeState contributions,
 * answered-question count, work-analysis count, adaptive-test count,
 * source course names, last evidence timestamp.
 *
 * Pure-deterministic given a DB snapshot — same inputs produce the
 * same output. Hash-stability matters because the evidence is what
 * gets signed.
 */

import { db } from "@/lib/db";
import type { CredentialEvidence } from "@/lib/types/credentials";
import { AUTO_LINK_THRESHOLD } from "@/lib/types/universal-skill";

/**
 * Aggregate evidence for a (student, universalConcept) pair. Returns
 * null when the student has no contributing per-course KnowledgeState
 * rows yet (i.e. they shouldn't be eligible).
 */
export async function assembleCredentialEvidence(args: {
  studentId: string;
  universalConceptId: string;
}): Promise<CredentialEvidence | null> {
  const [universal, ks] = await Promise.all([
    db.universalConcept.findUnique({
      where: { id: args.universalConceptId },
      select: { id: true, name: true, slug: true },
    }),
    db.universalKnowledgeState.findUnique({
      where: {
        studentId_universalConceptId: {
          studentId: args.studentId,
          universalConceptId: args.universalConceptId,
        },
      },
      select: { pKnown: true, updatedAt: true },
    }),
  ]);
  if (!universal || !ks) return null;

  // Contributing per-course KnowledgeStates (auto-linked or
  // professor-confirmed).
  const contribs = await db.knowledgeState.findMany({
    where: {
      studentId: args.studentId,
      concept: {
        universalLink: {
          universalConceptId: args.universalConceptId,
          OR: [
            { mappingConfidence: { gte: AUTO_LINK_THRESHOLD } },
            { source: "professor-confirmed" },
          ],
        },
      },
    },
    select: {
      conceptId: true,
      responseCount: true,
      lastUpdated: true,
      course: { select: { code: true } },
    },
  });
  if (contribs.length === 0) return null;

  const conceptIds = contribs.map((c) => c.conceptId);
  const [answeredQuestions, workAnalyses, adaptiveTests] = await Promise.all([
    // Distinct AttemptResponse rows whose Question links to one of the
    // contributing concepts.
    db.attemptResponse.count({
      where: {
        attempt: { studentId: args.studentId },
        question: { concepts: { some: { conceptId: { in: conceptIds } } } },
        isCorrect: { not: null },
      },
    }),
    db.workAnalysis.count({
      where: {
        studentId: args.studentId,
        conceptHintId: { in: conceptIds },
      },
    }),
    db.adaptiveTest.count({
      where: {
        studentId: args.studentId,
        conceptId: { in: conceptIds },
      },
    }),
  ]);

  const sourceCourseCodes = Array.from(
    new Set(contribs.map((c) => c.course.code)),
  ).sort();
  const lastEvidenceAt = contribs.reduce(
    (latest, c) => (c.lastUpdated > latest ? c.lastUpdated : latest),
    contribs[0].lastUpdated,
  );

  return {
    universalConceptName: universal.name,
    universalConceptSlug: universal.slug,
    pKnown: ks.pKnown,
    counts: {
      answeredQuestions,
      workAnalyses,
      adaptiveTests,
      contributingCourses: sourceCourseCodes.length,
    },
    sourceCourseCodes,
    lastEvidenceAt: lastEvidenceAt.toISOString(),
  };
}
