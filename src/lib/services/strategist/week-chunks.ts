import { db } from "@/lib/db";

/**
 * UX Wave 2 — read the Strategist's most-recent week plan for a student
 * × course pair. Used by the Path Week Strip and the Today week chip.
 *
 * The Strategist persists `payload` as a JSON blob whose top-level shape
 * is dictated by `StrategistOutput` in
 * `src/lib/agents/definitions/council/strategist.ts`. This helper does
 * defensive shape-checking so a payload-shape change can't crash the UI.
 */

export type WeekChunk = {
  /** ISO date for this chunk (the day Atlas planned). */
  date: string;
  /** Short title — e.g. "Practice Merge Sort". */
  title: string;
  /** Estimated minutes for the chunk. */
  estimatedMinutes: number;
  /** Chunk type — informs which icon the UI renders. */
  kind: "session" | "review" | "mission" | "rest" | "exam";
  /** Optional concept anchor. */
  conceptId?: string | null;
  /** Optional one-line "why" for hover. */
  why?: string | null;
};

export type Milestone = {
  label: string;
  atDate: string;
  requiredPKnown: number;
  conceptIds?: string[];
};

export type RiskFlag = {
  kind: "behind" | "drifting" | "new" | "overcommitted";
  summary: string;
};

export type StrategistWeekPayload = {
  weekChunks: WeekChunk[];
  milestones: Milestone[];
  riskFlags: RiskFlag[];
  totalPlannedMinutes: number;
};

const EMPTY: StrategistWeekPayload = {
  weekChunks: [],
  milestones: [],
  riskFlags: [],
  totalPlannedMinutes: 0,
};

export async function getStrategistWeek(args: {
  studentId: string;
  courseId: string;
}): Promise<StrategistWeekPayload> {
  let row;
  try {
    row = await db.strategicPlan.findFirst({
      where: { studentId: args.studentId, courseId: args.courseId },
      orderBy: { generatedAt: "desc" },
      select: { payload: true },
    });
  } catch {
    return EMPTY;
  }
  if (!row?.payload || typeof row.payload !== "object") return EMPTY;

  const p = row.payload as Record<string, unknown>;
  const weekChunks = Array.isArray(p.weekPlan)
    ? (p.weekPlan as unknown[]).map(coerceChunk).filter((c): c is WeekChunk => c !== null)
    : [];
  const milestones = Array.isArray(p.milestones)
    ? (p.milestones as unknown[]).map(coerceMilestone).filter((m): m is Milestone => m !== null)
    : [];
  const riskFlags = Array.isArray(p.riskFlags)
    ? (p.riskFlags as unknown[]).map(coerceRisk).filter((r): r is RiskFlag => r !== null)
    : [];
  const totalPlannedMinutes = weekChunks.reduce((s, c) => s + c.estimatedMinutes, 0);

  return { weekChunks, milestones, riskFlags, totalPlannedMinutes };
}

function coerceChunk(v: unknown): WeekChunk | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  if (typeof r.date !== "string" || typeof r.title !== "string") return null;
  const minutes = typeof r.estimatedMinutes === "number" ? r.estimatedMinutes : 20;
  const kindStr = typeof r.kind === "string" ? r.kind : "session";
  const kind = (
    kindStr === "review" || kindStr === "mission" || kindStr === "rest" || kindStr === "exam"
      ? kindStr
      : "session"
  ) as WeekChunk["kind"];
  return {
    date: r.date,
    title: r.title,
    estimatedMinutes: Math.max(0, minutes),
    kind,
    conceptId: typeof r.conceptId === "string" ? r.conceptId : null,
    why: typeof r.why === "string" ? r.why : null,
  };
}

function coerceMilestone(v: unknown): Milestone | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  if (typeof r.label !== "string" || typeof r.atDate !== "string") return null;
  const required = typeof r.requiredPKnown === "number" ? r.requiredPKnown : 0;
  return {
    label: r.label,
    atDate: r.atDate,
    requiredPKnown: clamp01(required),
    conceptIds: Array.isArray(r.conceptIds)
      ? (r.conceptIds as unknown[]).filter((s): s is string => typeof s === "string")
      : undefined,
  };
}

function coerceRisk(v: unknown): RiskFlag | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const k = typeof r.kind === "string" ? r.kind : "";
  if (k !== "behind" && k !== "drifting" && k !== "new" && k !== "overcommitted") return null;
  if (typeof r.summary !== "string") return null;
  return { kind: k, summary: r.summary };
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}
