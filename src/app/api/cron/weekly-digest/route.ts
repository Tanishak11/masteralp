import { db } from "@/lib/db";
import { cronHandler } from "@/lib/cron-auth";
import { getEmailProvider } from "@/lib/email/provider";
import { weeklyDigestEmail } from "@/lib/email/templates";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

/**
 * Sends weekly digest emails to active students.
 * Triggered weekly by Vercel Cron (Sunday 14:00 UTC).
 */
const handler = cronHandler("weekly-digest", async () => {
  const oneWeekAgo = new Date();
  oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);

  const activeStudents = await db.user.findMany({
    where: { role: "STUDENT", onboardedAt: { not: null } },
    select: { id: true, name: true, email: true },
  });

  let sent = 0;
  let failed = 0;
  const emailProvider = getEmailProvider();

  for (const student of activeStudents) {
    const [streaks, attempts] = await Promise.all([
      db.studentStreak.findMany({
        where: { studentId: student.id },
        select: { currentStreak: true, weeklyMissionsCompleted: true },
      }),
      db.assessmentAttempt.count({
        where: { studentId: student.id, startedAt: { gte: oneWeekAgo } },
      }),
    ]);

    const maxStreak = Math.max(0, ...streaks.map((s) => s.currentStreak));
    const totalMissions = streaks.reduce(
      (sum, s) => sum + s.weeklyMissionsCompleted,
      0
    );

    // Skip students with no activity — no point spamming them.
    if (maxStreak === 0 && totalMissions === 0 && attempts === 0) continue;

    try {
      const template = weeklyDigestEmail({
        studentName: student.name.split(" ")[0],
        streakDays: maxStreak,
        missionsCompleted: totalMissions,
        assessmentsTaken: attempts,
      });
      await emailProvider.send({ to: student.email, ...template });
      sent++;
    } catch (err) {
      failed++;
      logger.warn("weekly-digest: individual send failed", {
        userId: student.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { sent, failed, total: activeStudents.length };
});

export { handler as GET, handler as POST };
