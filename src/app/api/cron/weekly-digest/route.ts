import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { getEmailProvider } from "@/lib/email/provider";
import { weeklyDigestEmail } from "@/lib/email/templates";

export const dynamic = "force-dynamic";

/**
 * Sends weekly digest emails to active students.
 * Call weekly via cron (e.g. every Sunday 9am).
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

  const oneWeekAgo = new Date();
  oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);

  try {
    const activeStudents = await db.user.findMany({
      where: {
        role: "STUDENT",
        onboardedAt: { not: null },
      },
      select: {
        id: true,
        name: true,
        email: true,
      },
    });

    let sent = 0;
    const emailProvider = getEmailProvider();

    for (const student of activeStudents) {
      const [streaks, attempts] = await Promise.all([
        db.studentStreak.findMany({
          where: { studentId: student.id },
          select: {
            currentStreak: true,
            weeklyMissionsCompleted: true,
          },
        }),
        db.assessmentAttempt.count({
          where: {
            studentId: student.id,
            startedAt: { gte: oneWeekAgo },
          },
        }),
      ]);

      const maxStreak = Math.max(0, ...streaks.map((s) => s.currentStreak));
      const totalMissions = streaks.reduce((sum, s) => sum + s.weeklyMissionsCompleted, 0);

      if (maxStreak === 0 && totalMissions === 0 && attempts === 0) continue;

      const template = weeklyDigestEmail({
        studentName: student.name.split(" ")[0],
        streakDays: maxStreak,
        missionsCompleted: totalMissions,
        assessmentsTaken: attempts,
      });

      await emailProvider.send({
        to: student.email,
        ...template,
      });

      sent++;
    }

    logger.info("Weekly digest sent", { sent, total: activeStudents.length });

    return NextResponse.json({ sent, total: activeStudents.length });
  } catch (err) {
    logger.error("Weekly digest failed", { error: String(err) });
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
