import { db } from "@/lib/db";
import { logEvent } from "@/lib/services/events";

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function isYesterday(date: Date, today: Date): boolean {
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  return isSameDay(date, yesterday);
}

function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

export async function recordActivity(studentId: string, courseId: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const weekStart = getWeekStart(new Date());

  const streak = await db.studentStreak.findUnique({
    where: { studentId_courseId: { studentId, courseId } },
  });

  if (!streak) {
    await db.studentStreak.create({
      data: {
        studentId,
        courseId,
        currentStreak: 1,
        longestStreak: 1,
        lastActivityDate: today,
        totalMissionsCompleted: 1,
        weeklyMissionsCompleted: 1,
        weekStartDate: weekStart,
      },
    });

    await logEvent({
      type: "STREAK_EXTENDED",
      userId: studentId,
      courseId,
      payload: { streak: 1 },
    });
    return;
  }

  const lastActivity = streak.lastActivityDate;
  const alreadyLoggedToday = lastActivity && isSameDay(lastActivity, today);

  let newStreak = streak.currentStreak;
  let eventType: "STREAK_EXTENDED" | "STREAK_BROKEN" | null = null;

  if (alreadyLoggedToday) {
    // Same day, just increment mission count
  } else if (lastActivity && isYesterday(lastActivity, new Date())) {
    newStreak = streak.currentStreak + 1;
    eventType = "STREAK_EXTENDED";
  } else {
    if (streak.currentStreak > 0) {
      eventType = "STREAK_BROKEN";
    }
    newStreak = 1;
    if (!eventType) eventType = "STREAK_EXTENDED";
  }

  const isNewWeek =
    !streak.weekStartDate || streak.weekStartDate.getTime() < weekStart.getTime();

  await db.studentStreak.update({
    where: { studentId_courseId: { studentId, courseId } },
    data: {
      currentStreak: newStreak,
      longestStreak: Math.max(streak.longestStreak, newStreak),
      lastActivityDate: today,
      totalMissionsCompleted: streak.totalMissionsCompleted + 1,
      weeklyMissionsCompleted: isNewWeek
        ? 1
        : streak.weeklyMissionsCompleted + 1,
      weekStartDate: isNewWeek ? weekStart : streak.weekStartDate,
    },
  });

  if (eventType) {
    await logEvent({
      type: eventType,
      userId: studentId,
      courseId,
      payload: { streak: newStreak, previousStreak: streak.currentStreak },
    });
  }
}

export async function getStreak(studentId: string, courseId: string) {
  const streak = await db.studentStreak.findUnique({
    where: { studentId_courseId: { studentId, courseId } },
  });

  if (!streak) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      totalMissionsCompleted: 0,
      weeklyMissionsCompleted: 0,
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const lastActivity = streak.lastActivityDate;

  const isStale =
    lastActivity &&
    !isSameDay(lastActivity, today) &&
    !isYesterday(lastActivity, today);

  if (isStale && streak.currentStreak > 0) {
    await db.studentStreak.update({
      where: { studentId_courseId: { studentId, courseId } },
      data: { currentStreak: 0 },
    });
  }

  return {
    currentStreak: isStale ? 0 : streak.currentStreak,
    longestStreak: streak.longestStreak,
    totalMissionsCompleted: streak.totalMissionsCompleted,
    weeklyMissionsCompleted: streak.weeklyMissionsCompleted,
  };
}
