import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

/**
 * Resets streaks for students who missed a day.
 * Call daily via cron (e.g. Vercel Cron, Cloud Scheduler).
 *
 * Auth: Bearer token matching CRON_SECRET env var.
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

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(0, 0, 0, 0);

  try {
    const staleStreaks = await db.studentStreak.findMany({
      where: {
        currentStreak: { gt: 0 },
        lastActivityDate: { lt: yesterday },
      },
    });

    if (staleStreaks.length === 0) {
      return NextResponse.json({ reset: 0 });
    }

    const result = await db.studentStreak.updateMany({
      where: {
        id: { in: staleStreaks.map((s) => s.id) },
      },
      data: {
        currentStreak: 0,
        weeklyMissionsCompleted: 0,
      },
    });

    logger.info("Streak reset completed", {
      resetCount: result.count,
    });

    return NextResponse.json({ reset: result.count });
  } catch (err) {
    logger.error("Streak reset failed", { error: String(err) });
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
