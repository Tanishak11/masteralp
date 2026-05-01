import { db } from "@/lib/db";

/**
 * UX Wave 1 — surface for "Why this?".
 *
 * The Director writes a `DirectorTick` row every time it picks the next
 * action; the row's `trace` Json carries the reasoning the council went
 * through. This helper finds the most recent tick for a (student, course)
 * pair and returns a one-line headline plus an optional fuller body for
 * the Why-this sheet.
 *
 * Returns `null` when no recent tick exists — Today renders the planner's
 * own `bestNextAction.why.summary` as a fallback.
 */

export type DirectorExplain = {
  headline: string;
  body: string | null;
  decidedAt: Date;
  ticksAgo: number;
};

const FRESH_WINDOW_MS = 24 * 60 * 60 * 1000;

export async function getDirectorExplain(args: {
  studentId: string;
  courseId: string;
}): Promise<DirectorExplain | null> {
  // The DirectorTick table is keyed by (studentId, courseId, createdAt).
  // We pull the most recent row inside the freshness window.
  let tick: {
    createdAt: Date;
    trace: unknown;
  } | null = null;
  try {
    tick = await db.directorTick.findFirst({
      where: {
        studentId: args.studentId,
        courseId: args.courseId,
        createdAt: { gte: new Date(Date.now() - FRESH_WINDOW_MS) },
      },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, trace: true },
    });
  } catch {
    // If the table or column changed, fail soft — Today falls back to
    // the planner's own summary.
    return null;
  }
  if (!tick) return null;

  const { headline, body } = extractReasoning(tick.trace);
  if (!headline) return null;

  const recent = await db.directorTick.count({
    where: {
      studentId: args.studentId,
      courseId: args.courseId,
      createdAt: { gte: tick.createdAt },
    },
  });

  return {
    headline,
    body,
    decidedAt: tick.createdAt,
    ticksAgo: Math.max(0, recent - 1),
  };
}

/**
 * Walk the trace JSON for the most quotable headline. The trace shape is
 * not statically typed (it's a Json blob written by the Director), so we
 * defensively check a small set of candidate paths.
 */
function extractReasoning(trace: unknown): { headline: string | null; body: string | null } {
  if (!trace || typeof trace !== "object") return { headline: null, body: null };
  const t = trace as Record<string, unknown>;
  const headline =
    pickString(t.headline) ??
    pickString(t.summary) ??
    pickString((t.decision as Record<string, unknown> | undefined)?.summary) ??
    pickString((t.outcome as Record<string, unknown> | undefined)?.headline) ??
    null;
  const body =
    pickString(t.body) ??
    pickString(t.reasoning) ??
    pickString((t.decision as Record<string, unknown> | undefined)?.reasoning) ??
    null;
  return { headline, body };
}

function pickString(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const trimmed = v.trim();
  return trimmed.length > 0 ? trimmed : null;
}
