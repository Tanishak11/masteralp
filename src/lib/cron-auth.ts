import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { logger } from "@/lib/logger";

// ───────────────────────────────────────────────────────────────────────────
//  cron-auth.ts
//
//  Vercel Cron dispatches cron jobs via GET requests. Our existing cron
//  routes were POST-only and would have failed the moment a cron fired in
//  production. This helper centralises three things so every cron route
//  is consistent:
//
//    1. `assertCronAuth(req)` — verifies the caller is Vercel Cron or a
//       manual Bearer-token curl. Fails CLOSED: if CRON_SECRET is unset
//       the route returns 500, never runs the job.
//
//    2. `cronHandler(name, runner)` — wraps a job body in auth + timing +
//       structured error logging.
//
//    3. A single function that's exported as BOTH `GET` and `POST` so the
//       route works for Vercel Cron (GET) and manual curl (POST).
//
//  Vercel Cron will automatically include `Authorization: Bearer
//  <CRON_SECRET>` on requests when that env var exists on the project, so
//  we only need to verify the header — no custom signing required.
// ───────────────────────────────────────────────────────────────────────────

export interface CronAuthFailure {
  ok: false;
  response: NextResponse;
}

export interface CronAuthSuccess {
  ok: true;
}

export type CronAuthResult = CronAuthSuccess | CronAuthFailure;

/**
 * Verify the incoming request is an authorized cron trigger. Fails CLOSED
 * when CRON_SECRET isn't configured.
 */
export function assertCronAuth(req: Request): CronAuthResult {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    logger.error("CRON_SECRET not configured; refusing cron request");
    return {
      ok: false,
      response: NextResponse.json(
        { error: "CRON_SECRET not configured" },
        { status: 500 }
      ),
    };
  }

  // Constant-time comparison to avoid leaking the secret one byte at a
  // time via response-time differences. Buffers must be the same length
  // for timingSafeEqual; the early length check is itself a constant-time
  // gate (the lengths are public — only the byte contents are secret).
  const authHeader = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${cronSecret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  return { ok: true };
}

/**
 * Wraps a cron job body with auth, timing, and error handling.
 * Usage:
 *
 *   const handler = cronHandler("streak-reset", async () => {
 *     // ... do the work
 *     return { reset: 5 };
 *   });
 *   export const GET = handler;
 *   export const POST = handler;
 */
export function cronHandler<T>(
  jobName: string,
  runner: () => Promise<T>
): (req: Request) => Promise<NextResponse> {
  return async (req: Request) => {
    const auth = assertCronAuth(req);
    if (!auth.ok) return auth.response;

    const start = Date.now();
    try {
      const result = await runner();
      const durationMs = Date.now() - start;
      logger.info(`cron:${jobName} completed`, { durationMs });
      return NextResponse.json(result ?? { ok: true });
    } catch (err) {
      const durationMs = Date.now() - start;
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`cron:${jobName} failed`, {
        error: message,
        durationMs,
        stack: err instanceof Error ? err.stack?.slice(0, 2000) : undefined,
      });
      return NextResponse.json(
        { error: "Internal error", message },
        { status: 500 }
      );
    }
  };
}
