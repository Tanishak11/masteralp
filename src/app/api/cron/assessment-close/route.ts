import { db } from "@/lib/db";
import { cronHandler } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

/**
 * Closes assessments past their `closesAt` deadline and auto-submits
 * in-progress attempts. Triggered hourly by Vercel Cron.
 */
const handler = cronHandler("assessment-close", async () => {
  const now = new Date();

  const expiredAssessments = await db.assessment.findMany({
    where: { status: "PUBLISHED", closesAt: { lte: now } },
    select: { id: true, title: true },
  });

  if (expiredAssessments.length === 0) return { closed: 0, autoSubmitted: 0 };

  const ids = expiredAssessments.map((a) => a.id);

  const [closedResult, autoSubmitResult] = await Promise.all([
    db.assessment.updateMany({
      where: { id: { in: ids } },
      data: { status: "CLOSED" },
    }),
    db.assessmentAttempt.updateMany({
      where: { assessmentId: { in: ids }, status: "IN_PROGRESS" },
      data: { status: "SUBMITTED", submittedAt: now },
    }),
  ]);

  logger.info("Assessment auto-close completed", {
    closed: closedResult.count,
    autoSubmitted: autoSubmitResult.count,
    assessments: expiredAssessments.map((a) => a.title).slice(0, 20),
  });

  return {
    closed: closedResult.count,
    autoSubmitted: autoSubmitResult.count,
  };
});

export { handler as GET, handler as POST };
