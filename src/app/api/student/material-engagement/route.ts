import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { MaterialEngagementType } from "@/generated/prisma/client";

/**
 * POST /api/student/material-engagement — Phase 23 (Pillar 5) P-read/5.
 *
 * Batch ingest for `MaterialEngagementEvent` rows fired from the
 * Read-Along surface. Designed to be called via `navigator.sendBeacon`
 * on page-unload so dwell signals don't get dropped when the student
 * navigates away — the tradeoff is that the response body isn't read
 * by the caller, so we never throw a 500 (always 204/200) and absorb
 * row-level errors into a count.
 *
 * Body: { events: Array<{
 *   materialId: string,
 *   chunkId?: string,
 *   eventType: "OPENED" | "DWELLED" | "HIGHLIGHTED" | "CONFUSED" | "COMPLETED",
 *   dwellMs?: number,
 *   highlightText?: string,
 * }> }
 *
 * Rate-limit-friendly: caps `events` at MAX_EVENTS_PER_REQUEST so an
 * accidental flood doesn't bloat the table. Per-event invalid types
 * are skipped, not rejected — the batch still writes the valid rows.
 */

const MAX_EVENTS_PER_REQUEST = 100;
const ALLOWED_TYPES: ReadonlySet<string> = new Set([
  "OPENED",
  "DWELLED",
  "HIGHLIGHTED",
  "CONFUSED",
  "COMPLETED",
]);

type IncomingEvent = {
  materialId?: string;
  chunkId?: string | null;
  eventType?: string;
  dwellMs?: number | null;
  highlightText?: string | null;
};

type BatchBody = { events?: IncomingEvent[] };

export async function POST(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  let body: BatchBody;
  try {
    body = (await req.json()) as BatchBody;
  } catch {
    return NextResponse.json(
      { ok: false, reason: "invalid_body" },
      { status: 400 },
    );
  }

  const events = Array.isArray(body.events) ? body.events : [];
  if (events.length === 0) {
    return NextResponse.json({ ok: true, written: 0, skipped: 0 });
  }

  const trimmed = events.slice(0, MAX_EVENTS_PER_REQUEST);

  // Validate + shape per-event. Skip invalid rows rather than 400 the
  // batch — beacons are fire-and-forget and partial success is fine.
  const valid: Array<{
    studentId: string;
    materialId: string;
    chunkId: string | null;
    eventType: MaterialEngagementType;
    dwellMs: number | null;
    highlightText: string | null;
  }> = [];
  let skipped = 0;
  for (const e of trimmed) {
    if (typeof e?.materialId !== "string" || !e.materialId) {
      skipped += 1;
      continue;
    }
    if (typeof e.eventType !== "string" || !ALLOWED_TYPES.has(e.eventType)) {
      skipped += 1;
      continue;
    }
    valid.push({
      studentId: userId,
      materialId: e.materialId,
      chunkId: typeof e.chunkId === "string" && e.chunkId ? e.chunkId : null,
      eventType: e.eventType as MaterialEngagementType,
      dwellMs:
        typeof e.dwellMs === "number" && Number.isFinite(e.dwellMs)
          ? Math.max(0, Math.floor(e.dwellMs))
          : null,
      highlightText:
        typeof e.highlightText === "string" && e.highlightText
          ? e.highlightText.slice(0, 800)
          : null,
    });
  }

  if (valid.length === 0) {
    return NextResponse.json({ ok: true, written: 0, skipped });
  }

  let written = 0;
  try {
    const result = await db.materialEngagementEvent.createMany({
      data: valid,
      skipDuplicates: false,
    });
    written = result.count;
  } catch (err) {
    logger.warn("material-engagement: batch write failed", {
      studentId: userId,
      attempted: valid.length,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return NextResponse.json({ ok: true, written, skipped });
}
