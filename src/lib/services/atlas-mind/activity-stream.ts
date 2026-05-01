import { db } from "@/lib/db";

/**
 * UX Wave 7 — Server-side activity aggregator.
 *
 * Pulls recent council activity for a single student across the same
 * three sources the W3 teaser used (DirectorTick, AtlasNudge,
 * LearningEvent) plus accepts a `since` timestamp so the SSE endpoint
 * can re-run on a tick and emit only rows newer than the last emit.
 *
 * Returns an array sorted oldest→newest so consumers can append to
 * an in-flight feed without de-duping.
 */

export interface MindActivity {
  id: string;
  agentId: string;
  agentLabel: string;
  summary: string;
  ts: string;
  /** Source row kind so the client can route to the right drill sheet. */
  kind: "tick" | "nudge" | "event";
  /** Raw payload exposed for the W7 reasoning stream — undefined when
   * the source has no payload. */
  payload?: Record<string, unknown> | null;
}

export async function fetchActivitySince(
  studentId: string,
  since: Date,
  limit = 12,
): Promise<MindActivity[]> {
  const [ticks, nudges, events] = await Promise.all([
    safeTicks(studentId, since),
    safeNudges(studentId, since),
    safeEvents(studentId, since),
  ]);
  return [...ticks, ...nudges, ...events]
    .sort((a, b) => (a.ts < b.ts ? -1 : 1))
    .slice(-limit);
}

async function safeTicks(studentId: string, since: Date): Promise<MindActivity[]> {
  try {
    const rows = await db.directorTick.findMany({
      where: { studentId, createdAt: { gt: since } },
      orderBy: { createdAt: "asc" },
      take: 6,
      select: { id: true, createdAt: true, trace: true },
    });
    return rows.map((r) => ({
      id: `tick:${r.id}`,
      agentId: "director",
      agentLabel: "Director",
      summary: extractSummary(r.trace) ?? "Re-evaluated your next action",
      ts: r.createdAt.toISOString(),
      kind: "tick" as const,
      payload: (r.trace as Record<string, unknown> | null) ?? null,
    }));
  } catch {
    return [];
  }
}

async function safeNudges(studentId: string, since: Date): Promise<MindActivity[]> {
  try {
    const dbAny = db as unknown as {
      atlasNudge?: {
        findMany: (args: unknown) => Promise<
          Array<{ id: string; kind: string; payload: unknown; createdAt: Date }>
        >;
      };
    };
    if (!dbAny.atlasNudge) return [];
    const rows = await dbAny.atlasNudge.findMany({
      where: { studentId, createdAt: { gt: since } },
      orderBy: { createdAt: "asc" },
      take: 6,
      select: { id: true, kind: true, payload: true, createdAt: true },
    });
    return (rows ?? []).map((r) => {
      const payloadObj = (r.payload && typeof r.payload === "object" ? (r.payload as Record<string, unknown>) : null);
      const headline =
        typeof payloadObj?.headline === "string" ? (payloadObj.headline as string) : "";
      return {
        id: `nudge:${r.id}`,
        agentId: "nudges",
        agentLabel: prettyKind(r.kind),
        summary: headline || `Queued a ${prettyKind(r.kind).toLowerCase()} ping`,
        ts: r.createdAt.toISOString(),
        kind: "nudge" as const,
        payload: payloadObj,
      };
    });
  } catch {
    return [];
  }
}

async function safeEvents(studentId: string, since: Date): Promise<MindActivity[]> {
  try {
    const rows = await db.learningEvent.findMany({
      where: { userId: studentId, createdAt: { gt: since } },
      orderBy: { createdAt: "asc" },
      take: 6,
      select: { id: true, type: true, createdAt: true, payload: true },
    });
    const interesting = rows.filter((r) =>
      [
        "RESPONSE_ANSWERED",
        "ASSESSMENT_SUBMITTED",
        "MISSION_COMPLETED",
        "TEACH_BACK_SCORED",
        "VERIFIER_FLAGGED",
      ].includes(String(r.type)),
    );
    return interesting.map((r) => ({
      id: `event:${r.id}`,
      agentId: kindToAgent(String(r.type)),
      agentLabel: kindToLabel(String(r.type)),
      summary:
        extractSummary(r.payload) ??
        `Recorded a ${String(r.type).toLowerCase().replace(/_/g, " ")}`,
      ts: r.createdAt.toISOString(),
      kind: "event" as const,
      payload: (r.payload as Record<string, unknown> | null) ?? null,
    }));
  } catch {
    return [];
  }
}

function extractSummary(v: unknown): string | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  if (typeof r.summary === "string") return r.summary;
  if (typeof r.headline === "string") return r.headline;
  if (typeof r.title === "string") return r.title;
  return null;
}

function prettyKind(kind: string): string {
  switch (kind) {
    case "FORGETTING":
    case "FORGETTING_DUE":
      return "Refresh memory";
    case "DEADLINE":
    case "DEADLINE_PRESSURE":
      return "Deadline ping";
    case "WIN_CELEBRATION":
      return "Win unlocked";
    case "STREAK_SAVE":
      return "Streak save";
    case "PATTERN_ALERT":
      return "Pattern alert";
    default:
      return kind;
  }
}

function kindToAgent(kind: string): string {
  if (kind === "TEACH_BACK_SCORED") return "open-response-grader";
  if (kind === "VERIFIER_FLAGGED") return "verifier";
  if (kind === "MISSION_COMPLETED") return "strategist";
  return "examiner";
}

function kindToLabel(kind: string): string {
  if (kind === "TEACH_BACK_SCORED") return "Grader";
  if (kind === "VERIFIER_FLAGGED") return "Verifier";
  if (kind === "MISSION_COMPLETED") return "Strategist";
  return "Examiner";
}
