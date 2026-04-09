import { db } from "@/lib/db";
import { cronHandler } from "@/lib/cron-auth";

export const dynamic = "force-dynamic";

/**
 * Resets streaks for students who missed a day.
 * Triggered daily by Vercel Cron (see `vercel.json`).
 */
const handler = cronHandler("streak-reset", async () => {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(0, 0, 0, 0);

  const staleStreaks = await db.studentStreak.findMany({
    where: {
      currentStreak: { gt: 0 },
      lastActivityDate: { lt: yesterday },
    },
    select: { id: true },
  });

  if (staleStreaks.length === 0) return { reset: 0 };

  const result = await db.studentStreak.updateMany({
    where: { id: { in: staleStreaks.map((s) => s.id) } },
    data: {
      currentStreak: 0,
      weeklyMissionsCompleted: 0,
    },
  });

  return { reset: result.count };
});

export { handler as GET, handler as POST };
