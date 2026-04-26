import { z } from "zod/v4";
import type { LearningEventType } from "@/generated/prisma/enums";
import { logEvent } from "@/lib/services/events";
import { defineTool } from "./registry";

/**
 * Whitelist of event types agents are allowed to log. Anything that mutates
 * mastery, plan state, or gamification stays off-limits — those happen via
 * the engine, not via free-form agent emission.
 */
const allowedEventTypes = [
  "MATERIAL_VIEWED",
  "EXPLANATION_VIEWED",
  "INTERVENTION_CREATED",
  "MISSION_COMPLETED",
] as const;

const eventTypeSchema = z.enum(allowedEventTypes);

export const logEventTool = defineTool(
  "log_event",
  "Record a learning event for analytics. Use only when the student has actually done something observable (viewed material, finished a mission).",
  z.object({
    type: eventTypeSchema,
    conceptId: z.string().optional(),
    topicId: z.string().optional(),
    payload: z.record(z.string(), z.unknown()).optional(),
  }),
  async (args, ctx) => {
    await logEvent({
      type: args.type as LearningEventType,
      userId: ctx.studentId,
      courseId: ctx.courseId ?? undefined,
      conceptId: args.conceptId,
      topicId: args.topicId,
      payload: args.payload,
    });
    return { ok: true } as const;
  },
);
