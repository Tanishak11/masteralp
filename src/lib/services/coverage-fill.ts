/**
 * Phase 25 — nightly coverage-map rebuild.
 *
 * v1 scope: walks every active course, rebuilds the coverage map, and
 * surfaces aggregate gap-cell counts. The "actively generate questions
 * for the sparsest cells" loop is left as a follow-up — it's cost-heavy
 * (Question Composer + Critic per cell) and benefits from running with
 * an explicit professor opt-in.
 *
 * Used by both:
 *   - The Vercel cron at /api/cron/coverage-fill (04:45 UTC)
 *   - scripts/jobs/coverage-fill.ts (ad-hoc manual run)
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { rebuildCoverageMap } from "./coverage-map";

export type CoverageFillSummary = {
  coursesConsidered: number;
  coursesRebuilt: number;
  totalCells: number;
  totalFilledCells: number;
  totalGapCells: number;
  failed: number;
  durationMs: number;
};

export async function runNightlyCoverageFill(): Promise<CoverageFillSummary> {
  const started = Date.now();
  const courses = await db.course.findMany({
    where: { isActive: true },
    select: { id: true },
  });

  let coursesRebuilt = 0;
  let totalCells = 0;
  let totalFilledCells = 0;
  let totalGapCells = 0;
  let failed = 0;

  for (const course of courses) {
    try {
      const map = await rebuildCoverageMap(course.id);
      coursesRebuilt++;
      totalCells += map.totalCells;
      totalFilledCells += map.filledCells;
      totalGapCells += map.cells.filter((c) => !c.filled).length;
    } catch (err) {
      failed++;
      logger.warn("[coverage-fill] course rebuild failed", {
        courseId: course.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    coursesConsidered: courses.length,
    coursesRebuilt,
    totalCells,
    totalFilledCells,
    totalGapCells,
    failed,
    durationMs: Date.now() - started,
  };
}
