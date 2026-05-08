import { z } from "zod/v4";
import type { AgentMemoryType } from "@/generated/prisma/client";
import { writeMemory } from "../memory/writer";
import { defineTool } from "./registry";

const memoryTypeSchema = z.enum([
  "MISCONCEPTION",
  "PREFERENCE",
  "GOAL",
  "FACT",
  "BEHAVIOR",
]);

/**
 * Persist a single fact about the student. Caller is expected to have already
 * applied the agent's `memoryWriteTypes` whitelist — this tool intentionally
 * doesn't re-validate, since the orchestrator builds the per-agent registry
 * from that whitelist (so an agent only ever sees a `memory_write` tool whose
 * type union matches what it's allowed to write).
 *
 * Confidence defaults to 0.7 if the agent omits it; the writer dedups against
 * existing live entries via substring match.
 */
export const memoryWriteTool = defineTool(
  "memory_write",
  "Save one short, declarative fact about the student (≤280 chars). Use sparingly — only for things that will help future sessions.",
  z.object({
    type: memoryTypeSchema,
    content: z.string().min(3).max(280),
    confidence: z.number().min(0).max(1).optional(),
    source: z.string().optional(),
  }),
  async (args, ctx) => {
    const result = await writeMemory({
      studentId: ctx.studentId,
      courseId: ctx.courseId,
      type: args.type as AgentMemoryType,
      content: args.content,
      source: args.source ?? "agent",
      confidence: args.confidence,
    });
    return result;
  },
);
