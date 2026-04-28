import { z } from "zod/v4";
import {
  bulkReadForCourse,
  readKnowledgeState,
} from "@/lib/services/knowledge-state";
import { defineTool } from "./registry";

/**
 * Phase 8 — surface the BKT posterior to council agents.
 *
 * When called with `conceptId`, returns the deep view of one (student,
 * concept) pair: pKnown, variance, recent posterior trace. When called
 * with no args, returns the full per-concept rollup for the agent's
 * course context (sorted weakest-first).
 *
 * Used by Tactician (priority gating), Diagnostician (Bayesian
 * misconception inference), Examiner (target difficulty calibration),
 * and Strategist (milestone risk).
 */
export const getKnowledgeStateTool = defineTool(
  "get_knowledge_state",
  "Return the BKT posterior P(known) per concept for the student. Pass a conceptId for a single concept's full posterior + recent trace; omit it for the full course rollup sorted weakest-first.",
  z.object({
    conceptId: z.string().nullable().optional(),
  }),
  async (args, ctx) => {
    if (!ctx.courseId) {
      return { error: "No course in context" } as const;
    }

    if (args.conceptId) {
      const state = await readKnowledgeState(ctx.studentId, args.conceptId);
      if (!state) {
        return {
          conceptId: args.conceptId,
          hasState: false,
          message: "No responses yet for this concept; pKnown defaults apply.",
        } as const;
      }
      return {
        hasState: true,
        conceptId: state.conceptId,
        pKnown: round(state.pKnown),
        variance: round(state.variance),
        responseCount: state.responseCount,
        lastUpdated: state.lastUpdated.toISOString(),
        params: {
          pSlip: round(state.pSlip),
          pGuess: round(state.pGuess),
          pTransit: round(state.pTransit),
        },
        /// Most recent first; capped at 10 for token economy.
        recentTrace: state.history
          .slice(-10)
          .reverse()
          .map((h) => ({
            isCorrect: h.isCorrect,
            pBefore: round(h.pBefore),
            pAfter: round(h.pAfter),
            ts: h.ts,
          })),
      };
    }

    const all = await bulkReadForCourse(ctx.studentId, ctx.courseId);
    return {
      states: all.map((s) => ({
        conceptId: s.conceptId,
        pKnown: round(s.pKnown),
        variance: round(s.variance),
        responseCount: s.responseCount,
        lastUpdated: s.lastUpdated.toISOString(),
      })),
    };
  },
);

function round(x: number): number {
  return Math.round(x * 1000) / 1000;
}
