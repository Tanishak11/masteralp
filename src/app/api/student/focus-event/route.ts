import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

/**
 * POST /api/student/focus-event — Phase 24 (Pillar 8) focus signal
 * batch ingest. Mirror of /material-engagement, but feeds
 * `student_focus_events` so anxiety + overwhelm detectors can
 * aggregate over recent windows.
 *
 * Body: { events: Array<{
 *   eventType: "tab_blur" | "tab_focus" | "idle_start" | "idle_end",
 *   durationMs?: number,   // for "*_end" events: span of the prior state
 *   courseId?: string | null,
 *   occurredAt?: string,   // ISO; defaults to now() server-side
 * }> }
 *
 * sendBeacon-friendly:
 *   - Always 200 once auth passes (partial failures absorbed into a count).
 *   - Caps batch length so an accidental flood is bounded.
 *   - Per-event invalid types are skipped, not rejected.
 */

const MAX_EVENTS_PER_REQUEST = 60;
const ALLOWED_TYPES: ReadonlySet<string> = new Set([
  "tab_blur",
  "tab_focus",
  "idle_start",
  "idle_end",
]);

type IncomingEvent = {
  eventType?: string;
  durationMs?: number | null;
  courseId?: string | null;
  occurredAt?: string;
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

  const valid: Array<{
    studentId: string;
    courseId: string | null;
    eventType: string;
    durationMs: number | null;
    occurredAt: Date;
  }> = [];
  let skipped = 0;
  for (const e of trimmed) {
    if (typeof e.eventType !== "string" || !ALLOWED_TYPES.has(e.eventType)) {
      skipped += 1;
      continue;
    }
    let occurredAt = new Date();
    if (typeof e.occurredAt === "string") {
      const parsed = new Date(e.occurredAt);
      if (Number.isFinite(parsed.getTime())) occurredAt = parsed;
    }
    valid.push({
      studentId: userId,
      courseId: typeof e.courseId === "string" && e.courseId ? e.courseId : null,
      eventType: e.eventType,
      durationMs:
        typeof e.durationMs === "number" && Number.isFinite(e.durationMs)
          ? Math.max(0, Math.floor(e.durationMs))
          : null,
      occurredAt,
    });
  }

  if (valid.length === 0) {
    return NextResponse.json({ ok: true, written: 0, skipped });
  }

  let written = 0;
  try {
    const result = await db.studentFocusEvent.createMany({
      data: valid,
      skipDuplicates: false,
    });
    written = result.count;
  } catch (err) {
    logger.warn("focus-event: batch write failed", {
      studentId: userId,
      attempted: valid.length,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return NextResponse.json({ ok: true, written, skipped });
}
