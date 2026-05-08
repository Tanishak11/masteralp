import { db } from "@/lib/db";

/**
 * UX Wave 2 — provenance graph for an `AgentMemory` row.
 *
 * The Memory page exposes a "Why is this here?" affordance per entry.
 * This helper walks `AgentMemory.evidenceEventIds` (a `String[]` of
 * `LearningEvent.id`s the agent saw when writing the memory) and returns
 * a compact graph the UI can render: source events + downstream
 * decisions that consulted this memory.
 *
 * Cheap: at most 2 short queries. Returns an empty graph when the
 * memory has no recorded provenance.
 */

export type ProvenanceEvent = {
  id: string;
  kind: string;
  occurredAt: string;
  summary: string;
};

export type ProvenanceDecision = {
  id: string;
  kind: string;
  decidedAt: string;
  summary: string;
};

export type MemoryProvenance = {
  memoryId: string;
  sourceEvents: ProvenanceEvent[];
  downstreamDecisions: ProvenanceDecision[];
};

const EMPTY = (memoryId: string): MemoryProvenance => ({
  memoryId,
  sourceEvents: [],
  downstreamDecisions: [],
});

export async function getMemoryProvenance(memoryId: string): Promise<MemoryProvenance> {
  let memory;
  try {
    memory = await db.agentMemory.findUnique({
      where: { id: memoryId },
      select: {
        id: true,
        evidenceEventIds: true,
        studentId: true,
        courseId: true,
        createdAt: true,
      },
    });
  } catch {
    return EMPTY(memoryId);
  }
  if (!memory) return EMPTY(memoryId);

  const sourceEvents: ProvenanceEvent[] =
    memory.evidenceEventIds.length === 0
      ? []
      : await fetchEvents(memory.evidenceEventIds.slice(0, 12));

  const downstreamDecisions = await fetchDownstream({
    studentId: memory.studentId,
    courseId: memory.courseId,
    sinceMs: memory.createdAt.getTime(),
  });

  return { memoryId, sourceEvents, downstreamDecisions };
}

async function fetchEvents(ids: string[]): Promise<ProvenanceEvent[]> {
  try {
    const rows = await db.learningEvent.findMany({
      where: { id: { in: ids } },
      orderBy: { createdAt: "asc" },
      select: { id: true, type: true, createdAt: true, payload: true },
    });
    return rows.map((r) => ({
      id: r.id,
      kind: String(r.type),
      occurredAt: r.createdAt.toISOString(),
      summary: summarizePayload(r.payload),
    }));
  } catch {
    return [];
  }
}

async function fetchDownstream(args: {
  studentId: string;
  courseId: string | null;
  sinceMs: number;
}): Promise<ProvenanceDecision[]> {
  // We approximate "decisions that consulted this memory" by listing
  // DirectorTicks for this (student, course) pair after the memory was
  // written. Tighter linkage (which memory ids the tick read) is a
  // 20b/W7 enhancement on the Director trace shape.
  if (!args.courseId) return [];
  let ticks;
  try {
    ticks = await db.directorTick.findMany({
      where: {
        studentId: args.studentId,
        courseId: args.courseId,
        createdAt: { gte: new Date(args.sinceMs) },
      },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, createdAt: true, trace: true },
    });
  } catch {
    return [];
  }
  return ticks.map((t) => ({
    id: t.id,
    kind: "DIRECTOR_TICK",
    decidedAt: t.createdAt.toISOString(),
    summary: summarizeTrace(t.trace),
  }));
}

function summarizePayload(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "(no payload)";
  const p = payload as Record<string, unknown>;
  if (typeof p.summary === "string") return p.summary;
  if (typeof p.title === "string") return p.title;
  const keys = Object.keys(p).slice(0, 3);
  return keys.map((k) => `${k}=${stringify(p[k])}`).join(" · ");
}

function summarizeTrace(trace: unknown): string {
  if (!trace || typeof trace !== "object") return "(decision)";
  const t = trace as Record<string, unknown>;
  if (typeof t.summary === "string") return t.summary;
  if (typeof t.headline === "string") return t.headline;
  if (typeof t.decision === "object" && t.decision) {
    const d = t.decision as Record<string, unknown>;
    if (typeof d.summary === "string") return d.summary;
    if (typeof d.action === "string") return d.action;
  }
  return "(decision)";
}

function stringify(v: unknown): string {
  if (typeof v === "string") return v.slice(0, 30);
  if (typeof v === "number") return String(v);
  return Array.isArray(v) ? `[${v.length}]` : "{…}";
}
