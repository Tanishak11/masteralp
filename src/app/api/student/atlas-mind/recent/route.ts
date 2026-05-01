import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * UX Wave 3 — Atlas Mind teaser feed.
 *
 * Returns a small, recency-ordered list of council activity hints for
 * the signed-in student. We aggregate from:
 *   - Recent DirectorTicks (course-scoped reasoning)
 *   - Recent AtlasNudge rows (Strategist + nudge agents firing)
 *   - Recent LearningEvents (high-signal events that map to agent
 *     actions)
 *
 * Defensive — every read fails soft so the teaser disappears rather
 * than throws when a downstream model isn't on this branch.
 */

type Activity = {
  agentId: string;
  agentLabel: string;
  summary: string;
  ts: string;
};

const LIMIT = 6;

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ activities: [] });
  }
  const studentId = session.user.id;
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [ticks, nudges, events] = await Promise.all([
    safeTicks(studentId, since),
    safeNudges(studentId, since),
    safeEvents(studentId, since),
  ]);

  const merged: Activity[] = [...ticks, ...nudges, ...events]
    .sort((a, b) => (a.ts < b.ts ? 1 : -1))
    .slice(0, LIMIT);

  return NextResponse.json({ activities: merged });
}

async function safeTicks(studentId: string, since: Date): Promise<Activity[]> {
  try {
    const rows = await db.directorTick.findMany({
      where: { studentId, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: 4,
      select: { id: true, createdAt: true, trace: true },
    });
    return rows.map((r) => ({
      agentId: "director",
      agentLabel: "Director",
      summary: extractSummary(r.trace) ?? "Re-evaluated your next action",
      ts: r.createdAt.toISOString(),
    }));
  } catch {
    return [];
  }
}

async function safeNudges(studentId: string, since: Date): Promise<Activity[]> {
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
      where: { studentId, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: 3,
      select: { id: true, kind: true, payload: true, createdAt: true },
    });
    return (rows ?? []).map((r) => {
      const headline =
        r.payload && typeof r.payload === "object" && "headline" in r.payload
          ? String((r.payload as { headline?: unknown }).headline ?? "")
          : "";
      return {
        agentId: "nudges",
        agentLabel: prettyKind(r.kind),
        summary: headline || `Queued a ${prettyKind(r.kind).toLowerCase()} ping`,
        ts: r.createdAt.toISOString(),
      };
    });
  } catch {
    return [];
  }
}

async function safeEvents(studentId: string, since: Date): Promise<Activity[]> {
  try {
    const rows = await db.learningEvent.findMany({
      where: { userId: studentId, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: 4,
      select: { id: true, type: true, createdAt: true, payload: true },
    });
    const interesting = rows.filter((r) =>
      ["RESPONSE_ANSWERED", "ASSESSMENT_SUBMITTED"].includes(String(r.type)),
    );
    return interesting.slice(0, 2).map((r) => ({
      agentId: "examiner",
      agentLabel: "Examiner",
      summary:
        extractSummary(r.payload) ?? `Recorded a ${String(r.type).toLowerCase().replace("_", " ")}`,
      ts: r.createdAt.toISOString(),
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
    case "FORGETTING": return "Refresh memory";
    case "DEADLINE":   return "Deadline ping";
    case "WIN_CELEBRATION": return "Win unlocked";
    case "STREAK_SAVE":     return "Streak save";
    case "PATTERN_ALERT":   return "Pattern alert";
    default: return kind;
  }
}
