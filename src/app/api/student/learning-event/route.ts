import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { isErrorResponse, requireAuth } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { logEvent } from "@/lib/services/events";

/**
 * POST /api/student/learning-event — client-side instrumentation sink for
 * UI events that need to land in `LearningEvent`.
 *
 * V2.1 Q6/Q7 scope: the only two event shapes accepted today are the
 * reasoning-drawer-open and material-reference-chip-click signals. Both
 * piggy-back on existing `LearningEventType` enum values
 * (`EXPLANATION_VIEWED` / `MATERIAL_VIEWED`) with a `source` discriminator
 * in `payload` so they can be queried separately without an enum-extension
 * migration. The route is intentionally restrictive: an unknown
 * (type, source) pair is rejected rather than silently logged so the
 * surface stays tight and resistant to abuse as a generic event spammer.
 *
 * Mirrors the existing `/api/student/focus-event` pattern but writes to
 * `LearningEvent` (which feeds Director ticks + professor analytics)
 * rather than the focus-only `student_focus_events` table.
 */

const DRAWER_OPEN_SOURCE = "reasoning_drawer_open" as const;
const CHIP_CLICK_SOURCE = "reasoning_drawer_chip" as const;

const drawerOpenSchema = z.object({
  type: z.literal("EXPLANATION_VIEWED"),
  courseId: z.string().min(1).max(64),
  payload: z.object({
    source: z.literal(DRAWER_OPEN_SOURCE),
    surface: z.literal("path_page"),
  }),
});

const chipClickSchema = z.object({
  type: z.literal("MATERIAL_VIEWED"),
  courseId: z.string().min(1).max(64).optional(),
  payload: z.object({
    source: z.literal(CHIP_CLICK_SOURCE),
    surface: z.literal("reasoning_drawer"),
    chunkId: z.string().min(1).max(64),
    materialTitle: z.string().max(280),
  }),
});

const bodySchema = z.union([drawerOpenSchema, chipClickSchema]);

export async function POST(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid event" }, { status: 400 });
  }
  const evt = parsed.data;

  // Fire-and-forget — never block the client on directorTick or DB.
  // The helper already swallows errors; we surface a 202 so the client
  // can move on regardless of downstream latency.
  void logEvent({
    type: evt.type,
    userId,
    courseId: evt.courseId,
    payload: evt.payload as unknown as Record<string, unknown>,
  }).catch((err) => {
    logger.warn("learning-event route: logEvent failed", {
      userId,
      type: evt.type,
      source: evt.payload.source,
      error: err instanceof Error ? err.message : String(err),
    });
  });

  return NextResponse.json({ ok: true }, { status: 202 });
}
