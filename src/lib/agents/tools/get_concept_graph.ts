import { z } from "zod/v4";
import { buildConceptGraph } from "@/lib/services/concept-graph";
import { defineTool } from "./registry";

/**
 * Prerequisite-aware concept graph for the current course, with per-node
 * mastery state. Path Planner uses this to find the next concept whose
 * prerequisites are mastered but whose own mastery is low — i.e. the natural
 * next step.
 */
export const getConceptGraphTool = defineTool(
  "get_concept_graph",
  "Get the course's concept graph with prerequisite edges and per-concept mastery state. Use this to find concepts whose prereqs are mastered but the concept itself isn't.",
  z.object({}),
  async (_args, ctx) => {
    if (!ctx.courseId) {
      return { error: "No course in context" } as const;
    }
    const graph = await buildConceptGraph(ctx.studentId, ctx.courseId);
    return {
      nodes: graph.nodes.map((n) => ({
        id: n.id,
        name: n.name,
        mastery: n.mastery,
        state: n.state,
        hasMisconceptions: n.hasMisconceptions,
        isUnstable: n.isUnstable,
        estimatedMinutes: n.estimatedMinutes,
      })),
      edges: graph.edges,
      currentPosition: graph.currentPosition,
      masteredCount: graph.masteredCount,
      totalCount: graph.totalCount,
    };
  },
);
