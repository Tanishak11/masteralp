import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { cronHandler } from "@/lib/cron-auth";
import { refreshStrategicPlan } from "@/lib/services/strategic-plan";

export const dynamic = "force-dynamic";

/**
 * Phase 5 — nightly Strategist refresh cron.
 *
 * Walks every (student, course) pairing where the cached plan is older
 * than 18 hours OR doesn't exist, and dispatches a Strategist call.
 * Caps at 200 enrollments per run so a single fire never blows the
 * cron timeout. Long-tail courses get picked up over consecutive nights.
 *
 * Vercel Cron config (vercel.json) should schedule this at 05:00 UTC.
 *
 * Failure mode: per-enrollment errors are logged and skipped — one
 * student's misconfigured course never blocks the rest.
 */

const PER_RUN_CAP = 200;
const FRESH_WINDOW_MS = 18 * 60 * 60 * 1000;

const handler = cronHandler("strategic-refresh", async () => {
  const cutoff = new Date(Date.now() - FRESH_WINDOW_MS);

  // Pull a candidate set: enrollments whose latest StrategicPlan row is
  // either missing or older than the freshness window. We don't try to
  // be clever with a single SQL — Prisma + composite filter is cheap
  // enough at the scale we serve.
  const enrollments = await db.enrollment.findMany({
    where: { status: "APPROVED" },
    select: {
      studentId: true,
      courseId: true,
      course: { select: { universityId: true } },
    },
    take: PER_RUN_CAP * 4, // over-fetch; we filter in memory.
  });

  const stale: typeof enrollments = [];
  for (const e of enrollments) {
    if (stale.length >= PER_RUN_CAP) break;
    const latest = await db.strategicPlan.findFirst({
      where: { studentId: e.studentId, courseId: e.courseId },
      select: { generatedAt: true },
      orderBy: { generatedAt: "desc" },
    });
    if (!latest || latest.generatedAt < cutoff) stale.push(e);
  }

  let refreshed = 0;
  let failed = 0;
  for (const e of stale) {
    try {
      await refreshStrategicPlan({
        studentId: e.studentId,
        courseId: e.courseId,
        universityId: e.course.universityId,
      });
      refreshed++;
    } catch (err) {
      failed++;
      logger.warn("[cron strategic-refresh] enrollment failed", {
        studentId: e.studentId,
        courseId: e.courseId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    candidates: stale.length,
    refreshed,
    failed,
    perRunCap: PER_RUN_CAP,
  };
});

export { handler as GET, handler as POST };
