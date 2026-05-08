import { db } from "@/lib/db";
import type { AgentMemoryType } from "@/generated/prisma/client";

export type MemoryEntry = {
  id: string;
  type: AgentMemoryType;
  content: string;
  source: string;
  confidence: number;
  updatedAt: Date;
};

/**
 * Read live (non-deleted) memory entries for a student, optionally scoped to a
 * course and a set of types. Course-scoped reads include null-course entries
 * so global preferences (e.g. "prefers analogies") still apply.
 *
 * Capped at 50 entries — agents don't need long histories, and longer prompts
 * cost more and dilute attention.
 */
export async function readMemory(opts: {
  studentId: string;
  courseId: string | null;
  types?: readonly AgentMemoryType[];
  limit?: number;
}): Promise<MemoryEntry[]> {
  const { studentId, courseId, types, limit = 50 } = opts;
  const rows = await db.agentMemory.findMany({
    where: {
      studentId,
      deletedAt: null,
      ...(courseId !== null
        ? { OR: [{ courseId }, { courseId: null }] }
        : { courseId: null }),
      ...(types && types.length ? { type: { in: [...types] } } : {}),
    },
    orderBy: [{ confidence: "desc" }, { updatedAt: "desc" }],
    take: limit,
    select: {
      id: true,
      type: true,
      content: true,
      source: true,
      confidence: true,
      updatedAt: true,
    },
  });
  return rows;
}

/**
 * Convenience: read memory and format it as a markdown block for direct
 * injection into an agent's system prompt. Empty string if no entries match.
 */
export async function readMemoryAsPrompt(opts: {
  studentId: string;
  courseId: string | null;
  types: readonly AgentMemoryType[];
}): Promise<string> {
  const entries = await readMemory(opts);
  if (entries.length === 0) return "";
  return formatMemoryAsPrompt(entries);
}

/**
 * Convert memory entries to a markdown bullet list grouped by type. Keeps the
 * prompt scannable for the model.
 */
export function formatMemoryAsPrompt(entries: MemoryEntry[]): string {
  const groups = new Map<AgentMemoryType, MemoryEntry[]>();
  for (const e of entries) {
    const list = groups.get(e.type) ?? [];
    list.push(e);
    groups.set(e.type, list);
  }
  const labels: Record<AgentMemoryType, string> = {
    MISCONCEPTION: "Known misconceptions",
    PREFERENCE: "Learning preferences",
    GOAL: "Goals",
    FACT: "Facts about the student or course",
    BEHAVIOR: "Behavioral patterns",
  };
  const sections: string[] = [];
  for (const [type, list] of groups) {
    sections.push(`### ${labels[type]}`);
    for (const e of list) {
      sections.push(`- ${e.content}`);
    }
  }
  return sections.join("\n");
}
