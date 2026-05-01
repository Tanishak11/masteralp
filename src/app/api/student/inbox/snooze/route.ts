import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, parseBody, apiError, notFound } from "@/lib/api-utils";

const bodySchema = z.object({
  nudgeId: z.string().min(1),
  /// Snooze targets:
  ///   tomorrow_morning: 8am local tomorrow
  ///   after_session:    next time student starts a session (rescheduled to a far future time, lifted by session-engine)
  ///   thursday:         Thursday 9am local
  ///   custom_iso:       any explicit ISO timestamp
  ///   dismiss:          permanently dismiss
  ///   acted:            mark acted (didn't just dismiss, actually did the suggested thing)
  action: z.enum([
    "tomorrow_morning",
    "after_session",
    "thursday",
    "custom_iso",
    "dismiss",
    "acted",
  ]),
  customIso: z.string().datetime().optional(),
});

/**
 * POST /api/student/inbox/snooze — student-side action on an Atlas Pings
 * nudge. Supports snooze-to-time, dismiss, and "acted" (the student
 * acted on the nudge — distinguished from a passive dismiss for
 * nightly retention metrics).
 */
export async function POST(req: Request) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const parsed = await parseBody(req, bodySchema);
  if (parsed instanceof NextResponse) return parsed;

  const dbAny = db as unknown as {
    atlasNudge?: {
      findFirst: (args: unknown) => Promise<{ id: string; studentId: string } | null>;
      update: (args: unknown) => Promise<unknown>;
    };
  };
  if (!dbAny.atlasNudge) return apiError("Atlas Pings not enabled on this build", 503);

  const nudge = await dbAny.atlasNudge.findFirst({
    where: { id: parsed.nudgeId, studentId: userId },
  });
  if (!nudge) return notFound("Nudge not found");

  const now = new Date();
  let scheduledAt: Date | null = null;
  let dismissedAt: Date | null = null;
  let actedAt: Date | null = null;

  switch (parsed.action) {
    case "tomorrow_morning":
      scheduledAt = nextMorning(now);
      break;
    case "thursday":
      scheduledAt = nextWeekday(now, 4);
      break;
    case "after_session":
      // Far future; the session-engine clears this when the next session ends.
      scheduledAt = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
      break;
    case "custom_iso":
      if (!parsed.customIso) return apiError("customIso required for custom_iso", 422);
      scheduledAt = new Date(parsed.customIso);
      break;
    case "dismiss":
      dismissedAt = now;
      break;
    case "acted":
      actedAt = now;
      dismissedAt = now;
      break;
  }

  await dbAny.atlasNudge.update({
    where: { id: parsed.nudgeId },
    data: {
      scheduledAt: scheduledAt ?? undefined,
      dismissedAt: dismissedAt ?? undefined,
      actedAt: actedAt ?? undefined,
    },
  });

  return NextResponse.json({ ok: true });
}

function nextMorning(from: Date): Date {
  const d = new Date(from);
  d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  return d;
}

function nextWeekday(from: Date, weekday: number): Date {
  // weekday: 0 = Sun, 1 = Mon, ... 4 = Thu
  const d = new Date(from);
  const day = d.getDay();
  let delta = (weekday - day + 7) % 7;
  if (delta === 0) delta = 7;
  d.setDate(d.getDate() + delta);
  d.setHours(9, 0, 0, 0);
  return d;
}
