import { cronHandler } from "@/lib/cron-auth";
import { db } from "@/lib/db";
import { regenerateCohortSnapshot } from "@/lib/services/cohort-intelligence";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

/**
 * Phase 13 — daily Class Brain snapshot regenerator. Runs once per
 * day (cron schedule lives in the cron platform config) and walks
 * every active course, regenerating its cohort snapshot.
 *
 * Active = course has at least one APPROVED enrollment + isn't
 * archived. Per-course failures are logged but don't fail the cron;
 * the next run picks them up.
 */
const handler = cronHandler("cohort-snapshot", async () => {
  const courses = await db.course.findMany({
    where: {
      enrollments: { some: { status: "APPROVED" } },
    },
    select: { id: true, title: true },
  });

  let succeeded = 0;
  let failed = 0;
  for (const course of courses) {
    try {
      await regenerateCohortSnapshot({
        courseId: course.id,
        triggeredBy: "cron",
        triggeredByUserId: null,
      });
      succeeded++;
    } catch (err) {
      failed++;
      logger.warn("cohort-snapshot cron: per-course failure", {
        courseId: course.id,
        title: course.title,
        err: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return { coursesProcessed: courses.length, succeeded, failed };
});

export { handler as GET, handler as POST };
