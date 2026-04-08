import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { LinkSource } from "@/generated/prisma/enums";

/**
 * Materials knowledge graph — bidirectional linkage helpers.
 *
 * The materials system already extracts rich intelligence (topics, concepts,
 * difficulty, recommended uses) but historically these outputs floated as
 * free-text labels and JSON arrays. This module provides the connective
 * tissue: it tracks which materials power which assessments and study plans,
 * lets professors fix bad knowledge-graph links, and surfaces material
 * usage to both sides of the platform.
 *
 * Designed to be called from generation pipelines (assessment generation,
 * study plan generation) AND from the professor UI (manual relink, usage
 * lookup).
 */

// ── Assessment ↔ Material binding ──────────────────────────────────────────

/**
 * Record that an assessment was generated using these materials. Idempotent
 * — if the link already exists we update questionCount instead of erroring.
 *
 * Call this from assessment generation right after questions are persisted.
 * Pass the question→source map you already have from generation.
 */
export async function linkAssessmentToMaterials(
  assessmentId: string,
  materialIds: string[],
  options?: {
    role?: "source" | "reference" | "remediation";
    questionCounts?: Record<string, number>;
  },
): Promise<void> {
  if (materialIds.length === 0) return;
  const role = options?.role ?? "source";
  const counts = options?.questionCounts ?? {};

  for (const materialId of materialIds) {
    const questionCount = counts[materialId] ?? 0;
    await db.assessmentMaterial.upsert({
      where: { assessmentId_materialId: { assessmentId, materialId } },
      update: { role, questionCount },
      create: { assessmentId, materialId, role, questionCount },
    });
  }
  logger.info("Assessment linked to materials", {
    assessmentId,
    materialCount: materialIds.length,
    role,
  });
}

/**
 * Get all assessments that were built from a given material.
 * Drives the "Used in" panel on the materials detail page.
 */
export async function getAssessmentsUsingMaterial(materialId: string) {
  return db.assessmentMaterial.findMany({
    where: { materialId },
    orderBy: { createdAt: "desc" },
    include: {
      assessment: {
        select: {
          id: true,
          title: true,
          type: true,
          status: true,
          courseId: true,
          createdAt: true,
        },
      },
    },
  });
}

// ── StudyPlan ↔ Material binding ────────────────────────────────────────────

/**
 * Record that a study plan was generated using these materials. Same
 * idempotency semantics as linkAssessmentToMaterials.
 */
export async function linkStudyPlanToMaterials(
  planId: string,
  materialIds: string[],
  options?: {
    role?: "source" | "recommended" | "prerequisite";
    missionCounts?: Record<string, number>;
  },
): Promise<void> {
  if (materialIds.length === 0) return;
  const role = options?.role ?? "source";
  const counts = options?.missionCounts ?? {};

  for (const materialId of materialIds) {
    const missionCount = counts[materialId] ?? 0;
    await db.studyPlanMaterial.upsert({
      where: { planId_materialId: { planId, materialId } },
      update: { role, missionCount },
      create: { planId, materialId, role, missionCount },
    });
  }
  logger.info("Study plan linked to materials", {
    planId,
    materialCount: materialIds.length,
    role,
  });
}

/**
 * Get all study plans that were built from a given material.
 */
export async function getStudyPlansUsingMaterial(materialId: string) {
  return db.studyPlanMaterial.findMany({
    where: { materialId },
    orderBy: { createdAt: "desc" },
    include: {
      plan: {
        select: {
          id: true,
          studentId: true,
          courseId: true,
          status: true,
          updatedAt: true,
        },
      },
    },
  });
}

// ── Material usage summary (drives the "Used in" professor view) ──────────

export interface MaterialUsageSummary {
  materialId: string;
  assessmentCount: number;
  studyPlanCount: number;
  questionCount: number;
  recentAssessments: Array<{ id: string; title: string; createdAt: Date }>;
  topicLinkCounts: { exact: number; fuzzy: number; manual: number; unlinked: number };
  conceptLinkCounts: { exact: number; fuzzy: number; manual: number; unlinked: number };
}

export async function getMaterialUsageSummary(
  materialId: string,
): Promise<MaterialUsageSummary> {
  const [assessmentLinks, studyPlanLinks, questionCount, topicEntries, conceptEntries] =
    await Promise.all([
      db.assessmentMaterial.findMany({
        where: { materialId },
        include: {
          assessment: { select: { id: true, title: true, createdAt: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      db.studyPlanMaterial.count({ where: { materialId } }),
      db.question.count({ where: { sourceMaterialId: materialId } }),
      db.materialTopicEntry.findMany({
        where: { materialId },
        select: { linkSource: true },
      }),
      db.materialConceptEntry.findMany({
        where: { materialId },
        select: { linkSource: true },
      }),
    ]);

  const tally = (entries: { linkSource: LinkSource }[]) => {
    const counts = { exact: 0, fuzzy: 0, manual: 0, unlinked: 0 };
    for (const e of entries) {
      if (e.linkSource === "EXACT") counts.exact++;
      else if (e.linkSource === "FUZZY") counts.fuzzy++;
      else if (e.linkSource === "MANUAL") counts.manual++;
      else if (e.linkSource === "AI_INFERRED") counts.fuzzy++; // bucket with fuzzy for now
      else counts.unlinked++;
    }
    return counts;
  };

  return {
    materialId,
    assessmentCount: assessmentLinks.length,
    studyPlanCount: studyPlanLinks,
    questionCount,
    recentAssessments: assessmentLinks.map((l) => ({
      id: l.assessment.id,
      title: l.assessment.title,
      createdAt: l.assessment.createdAt,
    })),
    topicLinkCounts: tally(topicEntries),
    conceptLinkCounts: tally(conceptEntries),
  };
}

// ── Manual relink (professor override) ─────────────────────────────────────

/**
 * Let a professor explicitly link an extracted topic entry to a course
 * Topic. Marks the link as MANUAL with full confidence so future
 * re-analysis runs don't overwrite it.
 */
export async function manuallyLinkTopicEntry(
  topicEntryId: string,
  courseTopicId: string,
): Promise<void> {
  await db.materialTopicEntry.update({
    where: { id: topicEntryId },
    data: {
      courseTopicId,
      linkSource: "MANUAL",
      linkConfidence: 1,
    },
  });
}

export async function manuallyLinkConceptEntry(
  conceptEntryId: string,
  courseConceptId: string,
): Promise<void> {
  await db.materialConceptEntry.update({
    where: { id: conceptEntryId },
    data: {
      courseConceptId,
      linkSource: "MANUAL",
      linkConfidence: 1,
    },
  });
}

// ── Find materials covering a given topic / concept ────────────────────────

/**
 * Find all materials linked to a course Topic via the knowledge graph.
 * Returns materials ranked by link strength (manual > exact > fuzzy).
 *
 * Used by:
 *  - Study plan generation: "for this weak topic, what materials cover it?"
 *  - Student detail page: "what should I read to fix this gap?"
 */
export async function findMaterialsForTopic(
  courseTopicId: string,
  options: { limit?: number } = {},
) {
  const limit = options.limit ?? 10;
  const entries = await db.materialTopicEntry.findMany({
    where: { courseTopicId },
    include: {
      material: {
        select: {
          id: true,
          title: true,
          materialType: true,
          difficulty: true,
          estimatedStudyMins: true,
          summary: true,
        },
      },
    },
    take: limit * 2, // over-fetch since we sort by link source
  });

  // Rank: MANUAL > EXACT > FUZZY > AI_INFERRED > UNLINKED
  const sourceRank: Record<LinkSource, number> = {
    MANUAL: 4,
    EXACT: 3,
    FUZZY: 2,
    AI_INFERRED: 1,
    UNLINKED: 0,
  };
  entries.sort(
    (a, b) =>
      sourceRank[b.linkSource] - sourceRank[a.linkSource] ||
      (b.linkConfidence ?? 0) - (a.linkConfidence ?? 0),
  );

  return entries.slice(0, limit).map((e) => ({
    material: e.material,
    importance: e.importance,
    linkSource: e.linkSource,
    linkConfidence: e.linkConfidence,
  }));
}
