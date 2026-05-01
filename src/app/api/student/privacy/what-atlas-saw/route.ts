import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";

/**
 * UX Wave 6 — "What Atlas saw" feed.
 *
 * Returns the last ~30 observable rows attached to the user across
 * LearningEvent + AgentMemory. Anything older or non-soft-deleted
 * is excluded. The summary string is built server-side so the client
 * never sees raw payload JSON.
 */

const LIMIT = 30;

export async function GET() {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const [events, memories] = await Promise.all([
    db.learningEvent.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: LIMIT,
      select: { id: true, type: true, payload: true, createdAt: true },
    }),
    db.agentMemory.findMany({
      where: { studentId: userId, deletedAt: null },
      orderBy: { updatedAt: "desc" },
      take: LIMIT,
      select: {
        id: true,
        type: true,
        content: true,
        source: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
  ]);

  const rows = [
    ...events.map((e) => ({
      id: e.id,
      source: "learning-event" as const,
      kind: e.type,
      summary: summarizeEvent(e.type, e.payload),
      createdAt: e.createdAt.toISOString(),
    })),
    ...memories.map((m) => ({
      id: m.id,
      source: "agent-memory" as const,
      kind: m.type,
      summary: m.content.slice(0, 200),
      createdAt: m.updatedAt.toISOString(),
    })),
  ]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, LIMIT);

  return NextResponse.json({ rows });
}

function summarizeEvent(kind: string, payload: unknown): string {
  if (!payload || typeof payload !== "object") {
    return kind.replace(/_/g, " ").toLowerCase();
  }
  const p = payload as Record<string, unknown>;
  // Try a few common keys.
  if (typeof p.summary === "string") return p.summary;
  if (typeof p.title === "string") return p.title;
  if (typeof p.topic === "string") return `Practiced ${p.topic}`;
  if (typeof p.conceptName === "string") return `Touched concept: ${p.conceptName}`;
  return kind.replace(/_/g, " ").toLowerCase();
}
