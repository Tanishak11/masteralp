import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import StudentCoachPage from "@/app/student/coach/page";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

/**
 * Coach tab inside the mastery-path nav.
 *
 * Renders the same Learner Profile surface as the standalone
 * `/student/coach` page — Patterns (Coach Patterns agent), Rhythms,
 * Calibration, MemoryPreview (links into MemoryPanel for full CRUD),
 * Cohort Comparison, plus tone + pause settings. The course context is
 * only used for the auth + enrollment guard; learner profile signals
 * are student-level, not course-scoped.
 */
export default async function CoachTab({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true },
  });
  if (!enrollment) notFound();

  return <StudentCoachPage />;
}
