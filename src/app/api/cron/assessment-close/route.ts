import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

/**
 * Closes assessments that have passed their closesAt deadline.
 * Also auto-submits any in-progress attempts for those assessments.
 * Run hourly via cron.
 */
export async function POST(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 500 });
  }
  const authHeader = req.headers.get("authorization");
  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();

  try {
    const expiredAssessments = await db.assessment.findMany({
      where: {
        status: "PUBLISHED",
        closesAt: { lte: now },
      },
      select: { id: true, title: true },
    });

    if (expiredAssessments.length === 0) {
      return NextResponse.json({ closed: 0, autoSubmitted: 0 });
    }

    const ids = expiredAssessments.map((a) => a.id);

    const [closedResult, autoSubmitResult] = await Promise.all([
      db.assessment.updateMany({
        where: { id: { in: ids } },
        data: { status: "CLOSED" },
      }),
      db.assessmentAttempt.updateMany({
        where: {
          assessmentId: { in: ids },
          status: "IN_PROGRESS",
        },
        data: {
          status: "SUBMITTED",
          submittedAt: now,
        },
      }),
    ]);

    logger.info("Assessment auto-close completed", {
      closed: closedResult.count,
      autoSubmitted: autoSubmitResult.count,
      assessments: expiredAssessments.map((a) => a.title),
    });

    return NextResponse.json({
      closed: closedResult.count,
      autoSubmitted: autoSubmitResult.count,
    });
  } catch (err) {
    logger.error("Assessment auto-close failed", { error: String(err) });
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
