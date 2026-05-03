import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import StudentTodayPage from "@/app/student/today/page";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

/**
 * Today tab inside the mastery-path nav.
 *
 * Renders the same body as the student-level `/student/today` page
 * (yesterday recap, today action card, exam runway, horizon, etc.) so
 * the cards stay in sync with the standalone Today surface. The course
 * context is only used here for the auth/enrollment guard — the content
 * itself is course-agnostic and surfaces the most-recent course's plan
 * via `/api/student/today-action`.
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

  return <StudentTodayPage />;
}
