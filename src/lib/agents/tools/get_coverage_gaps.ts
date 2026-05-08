import { z } from "zod/v4";
import { findGapCells } from "@/lib/services/coverage-map";
import { defineTool } from "./registry";

/**
 * Phase 25 — surface the sparsest (concept × difficulty) cells in the
 * bank to council agents. Strategist consumes it to defer concepts
 * with thin coverage; the Bootstrap Question Composer reads it to
 * target gap-fill on later runs; the coverage-fill cron uses it to
 * pick targets.
 *
 * Returns up to `k` cells sorted weakest-first. Cells already at or
 * above COVERAGE_THRESHOLD_PER_CELL are excluded.
 */
export const getCoverageGapsTool = defineTool(
  "get_coverage_gaps",
  "Return the sparsest (concept, difficulty) cells in the course's question bank, weakest first. Cells filled to threshold are excluded. Use this to prioritize bank-fill or to defer recommending a concept whose bank is too thin.",
  z.object({
    k: z.number().int().min(1).max(50).optional(),
  }),
  async (args, ctx) => {
    if (!ctx.courseId) {
      return { error: "No course in context" } as const;
    }
    const cells = await findGapCells(ctx.courseId, args.k ?? 10);
    return {
      cells: cells.map((c) => ({
        conceptId: c.conceptId,
        conceptName: c.conceptName,
        difficulty: c.difficulty,
        approvedCount: c.approvedCount,
        pendingCount: c.pendingCount,
      })),
      total: cells.length,
    };
  },
);
