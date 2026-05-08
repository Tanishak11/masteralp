import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { cronHandler } from "@/lib/cron-auth";
import { generateNudgesForEnrollment } from "@/lib/services/nudges";

export const dynamic = "force-dynamic";

/**
 * Phase 6 — nightly Atlas Pings scan.
 *
 * Walks every approved enrollment and runs the per-kind generators
 * (forgetting, deadline). Per-enrollment errors are swallowed so one
 * misconfigured course never blocks the rest.
 *
 * Vercel Cron should schedule this at 03:00 UTC.
 */

const PER_RUN_CAP = 500;

const handler = cronHandler("nightly-nudges", async () => {
  const enrollments = await db.enrollment.findMany({
    where: { status: "APPROVED" },
    select: { studentId: true, courseId: true },
    take: PER_RUN_CAP,
  });

  let forgettingTotal = 0;
  let deadlineTotal = 0;
  let failed = 0;
  for (const e of enrollments) {
    try {
      const result = await generateNudgesForEnrollment(e);
      forgettingTotal += result.forgetting;
      deadlineTotal += result.deadline;
    } catch (err) {
      failed++;
      logger.warn("[cron nightly-nudges] enrollment failed", {
        studentId: e.studentId,
        courseId: e.courseId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    enrollments: enrollments.length,
    forgetting: forgettingTotal,
    deadline: deadlineTotal,
    total: forgettingTotal + deadlineTotal,
    failed,
  };
});

export { handler as GET, handler as POST };
