import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { CourseTodayPage } from "@/components/today/CourseTodayPage";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

/**
 * Today tab inside the mastery-path nav.
 *
 * Renders `CourseTodayPage` — the same Today layout as
 * `/student/today` but every card is passed the `courseId` so its
 * data filters to this specific course. Without that, opening BUS 284's
 * Today tab would surface deadlines, sessions, exams, and horizon items
 * from other enrolled courses (the bug the user hit on the BUS 284 tab).
 *
 * Cards that are inherently user-level (re-engagement, emotional state)
 * are intentionally omitted here — they live on the global
 * `/student/today` page.
 */
export default async function TodayTab({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true },
  });
  if (!enrollment) notFound();

  return <CourseTodayPage courseId={courseId} />;
}
