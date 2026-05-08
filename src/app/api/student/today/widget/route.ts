import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";

/**
 * UX Wave 8 — Compact "today" payload for Apple Watch + Android widget.
 *
 * Returns the next-best-action as a single line + estimated minutes +
 * the streak count + a lightweight progress percent. Designed to fit
 * a watch face glance: <140 char body, single primary action, no
 * pagination.
 *
 * Format is intentionally tiny so an iOS Shortcut can pull it on
 * cellular without paying for a heavier dashboard payload. The
 * Android home-screen widget reads the same shape via the manifest's
 * `widgets` field (when supported).
 *
 * Response shape:
 * {
 *   action: { title, minutes, href },
 *   streak: { days },
 *   progress: { mastered, total, pct }
 * }
 */

export async function GET() {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const studentId = authResult.userId;

  const [enrollment, mastery, streak] = await Promise.all([
    db.enrollment
      .findFirst({
        where: { studentId },
        orderBy: { enrolledAt: "desc" },
        select: { courseId: true },
      })
      .catch(() => null),
    db.conceptMastery
      .findMany({
        where: { studentId },
        select: { score: true },
      })
      .catch(() => []),
    db.gamificationStreak
      .findFirst({
        where: { studentId },
        orderBy: { updatedAt: "desc" },
        select: { currentStreak: true },
      })
      .catch(() => null),
  ]);

  if (!enrollment) {
    return NextResponse.json({
      action: {
        title: "Atlas is waiting",
        minutes: 0,
        href: "/student/dashboard",
      },
      streak: { days: 0 },
      progress: { mastered: 0, total: 0, pct: 0 },
    });
  }

  const course = await db.course
    .findUnique({
      where: { id: enrollment.courseId },
      select: { id: true, code: true, title: true },
    })
    .catch(() => null);

  const total = mastery.length;
  const mastered = mastery.filter((m) => m.score >= 0.85).length;
  const pct = total > 0 ? Math.round((mastered / total) * 100) : 0;

  return NextResponse.json({
    action: {
      title: course ? `Your ${course.code} mission` : "Today's mission",
      minutes: 12,
      href: course
        ? `/student/courses/${course.id}/mastery-path/today`
        : "/student/dashboard",
    },
    streak: { days: streak?.currentStreak ?? 0 },
    progress: { mastered, total, pct },
  });
}
