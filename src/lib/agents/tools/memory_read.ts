import { z } from "zod/v4";
import { readMemory } from "../memory/reader";
import { defineTool } from "./registry";

const memoryTypeSchema = z.enum([
  "MISCONCEPTION",
  "PREFERENCE",
  "GOAL",
  "FACT",
  "BEHAVIOR",
]);

/**
 * Read live memory entries for the current student. Course-scoped reads
 * automatically include global (no-course) entries — see memory/reader.ts.
 *
 * Agents can pass `types` to narrow to the categories they care about (e.g.
 * the Explain Simply agent only needs PREFERENCE).
 */
export const memoryReadTool = defineTool(
  "memory_read",
  "Read what you know about this student. Optionally filter by memory type. Returns at most 50 entries, ordered by confidence.",
  z.object({
    types: z.array(memoryTypeSchema).optional(),
  }),
  async (args, ctx) => {
    const entries = await readMemory({
      studentId: ctx.studentId,
      courseId: ctx.courseId,
      types: args.types,
    });
    return {
      entries: entries.map((e) => ({
        id: e.id,
        type: e.type,
        content: e.content,
        confidence: e.confidence,
        updatedAt: e.updatedAt.toISOString(),
      })),
    };
  },
);
