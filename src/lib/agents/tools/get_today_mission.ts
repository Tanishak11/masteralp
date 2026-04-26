import { z } from "zod/v4";
import { getTodaysMissions } from "@/lib/services/study-plan";
import { defineTool } from "./registry";

/**
 * Today's outstanding missions from the existing v1 study plan. Path Planner
 * may surface one of these as the recommended next action OR override with a
 * concept-graph-derived choice if mastery signals demand it.
 */
export const getTodayMissionTool = defineTool(
  "get_today_mission",
  "Get today's pending missions from the student's active study plan. Returns an empty list if no plan exists or all missions are done.",
  z.object({}),
  async (_args, ctx) => {
    if (!ctx.courseId) {
      return { error: "No course in context" } as const;
    }
    const { plan, missions } = await getTodaysMissions(ctx.studentId, ctx.courseId);
    return {
      planExists: !!plan,
      planStatus: plan?.status ?? null,
      missions: missions.map((m) => ({
        id: m.id,
        title: m.title,
        topicId: m.topicId,
        status: m.status,
        estimatedMinutes: m.estimatedMinutes,
        targetDate: m.targetDate?.toISOString() ?? null,
        itemCount: m.items.length,
      })),
    };
  },
);
