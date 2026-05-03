import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import StudentNotebookPage from "@/app/student/notebook/page";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

/**
 * Notebook tab inside the mastery-path nav.
 *
 * Renders the same body as the standalone `/student/notebook` page,
 * which already lists `NotebookEntry` rows (Coach Distill output)
 * grouped by course → week, with per-row edit/delete and a manual
 * composer. The course context here is only used for the auth +
 * enrollment guard — the page lists entries across all enrolled
 * courses and the student picks within it.
 */
export default async function NotebookTab({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true },
  });
  if (!enrollment) notFound();

  return <StudentNotebookPage />;
}
