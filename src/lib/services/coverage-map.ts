/**
 * Phase 25 — Coverage Map.
 *
 * For each (concept, difficulty bucket) pair on a course, count the
 * approved bank questions plus the pending QuestionCandidates. Cells
 * below COVERAGE_THRESHOLD_PER_CELL are reported as "gaps" — the
 * coverage-fill cron and the `get_coverage_gaps` tool both read off
 * this view.
 *
 * The map is rebuilt nightly by `scripts/jobs/coverage-fill.ts` (which
 * also schedules generation in the gap cells) and on-demand by the
 * Strategist + the review queue UI. Persisted via a single-row-per-course
 * `CoverageMap` table — Read once, write occasionally.
 */

import { db } from "@/lib/db";
import { logEvent } from "./events";
import type { DifficultyLevel } from "@/generated/prisma/enums";

export const COVERAGE_THRESHOLD_PER_CELL = 5;
export const COVERAGE_BUCKETS: DifficultyLevel[] = ["EASY", "MEDIUM", "HARD"];

export type CoverageCell = {
  conceptId: string;
  conceptName: string;
  difficulty: DifficultyLevel;
  approvedCount: number;
  pendingCount: number;
  /// approvedCount ≥ COVERAGE_THRESHOLD_PER_CELL.
  filled: boolean;
};

export type CoverageMapPayload = {
  cells: CoverageCell[];
  totalCells: number;
  filledCells: number;
  fillRatio: number;
  builtAt: string;
};

export async function rebuildCoverageMap(
  courseId: string,
): Promise<CoverageMapPayload> {
  const concepts = await db.concept.findMany({
    where: { courseId },
    select: { id: true, name: true, sortOrder: true },
    orderBy: { sortOrder: "asc" },
  });

  if (concepts.length === 0) {
    const empty: CoverageMapPayload = {
      cells: [],
      totalCells: 0,
      filledCells: 0,
      fillRatio: 0,
      builtAt: new Date().toISOString(),
    };
    await persistMap(courseId, empty);
    return empty;
  }

  const conceptIds = concepts.map((c) => c.id);

  const questionConceptRows = await db.questionConcept.findMany({
    where: { conceptId: { in: conceptIds } },
    select: {
      conceptId: true,
      question: { select: { difficulty: true } },
    },
  });

  const candidateRows = await db.questionCandidate.findMany({
    where: {
      courseId,
      conceptId: { in: conceptIds },
      status: { in: ["PENDING", "AUTO_APPROVED"] },
    },
    select: { conceptId: true, irtSeed: true },
  });

  // Bucket counts: key = `${conceptId}|${difficulty}`
  const approvedCounts = new Map<string, number>();
  for (const row of questionConceptRows) {
    const key = `${row.conceptId}|${row.question.difficulty}`;
    approvedCounts.set(key, (approvedCounts.get(key) ?? 0) + 1);
  }

  const pendingCounts = new Map<string, number>();
  for (const row of candidateRows) {
    const irt = row.irtSeed as { irtDifficulty?: number } | null;
    const bucket = bucketFromTheta(irt?.irtDifficulty ?? 0);
    const key = `${row.conceptId}|${bucket}`;
    pendingCounts.set(key, (pendingCounts.get(key) ?? 0) + 1);
  }

  const cells: CoverageCell[] = [];
  for (const concept of concepts) {
    for (const bucket of COVERAGE_BUCKETS) {
      const approved = approvedCounts.get(`${concept.id}|${bucket}`) ?? 0;
      const pending = pendingCounts.get(`${concept.id}|${bucket}`) ?? 0;
      cells.push({
        conceptId: concept.id,
        conceptName: concept.name,
        difficulty: bucket,
        approvedCount: approved,
        pendingCount: pending,
        filled: approved >= COVERAGE_THRESHOLD_PER_CELL,
      });
    }
  }

  const filledCells = cells.filter((c) => c.filled).length;
  const payload: CoverageMapPayload = {
    cells,
    totalCells: cells.length,
    filledCells,
    fillRatio: cells.length > 0 ? filledCells / cells.length : 0,
    builtAt: new Date().toISOString(),
  };

  await persistMap(courseId, payload);

  await logEvent({
    type: "COVERAGE_MAP_REBUILT",
    userId: "system",
    courseId,
    payload: {
      totalCells: cells.length,
      filledCells,
      fillRatio: payload.fillRatio,
    },
  });

  return payload;
}

async function persistMap(
  courseId: string,
  payload: CoverageMapPayload,
): Promise<void> {
  await db.coverageMap.upsert({
    where: { courseId },
    update: {
      payload: payload as unknown as object,
      rebuiltAt: new Date(),
    },
    create: {
      courseId,
      payload: payload as unknown as object,
    },
  });
}

export async function readCoverageMap(
  courseId: string,
): Promise<CoverageMapPayload | null> {
  const row = await db.coverageMap.findUnique({
    where: { courseId },
    select: { payload: true },
  });
  if (!row) return null;
  return row.payload as unknown as CoverageMapPayload;
}

export async function findGapCells(
  courseId: string,
  k: number = 10,
): Promise<CoverageCell[]> {
  let map = await readCoverageMap(courseId);
  if (!map) {
    map = await rebuildCoverageMap(courseId);
  }
  return map.cells
    .filter((c) => !c.filled)
    .sort((a, b) => a.approvedCount - b.approvedCount)
    .slice(0, Math.max(0, k));
}

function bucketFromTheta(theta: number): DifficultyLevel {
  if (theta < -0.5) return "EASY";
  if (theta > 0.5) return "HARD";
  return "MEDIUM";
}
