import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import StudentCoachPage from "@/app/student/coach/page";
import { MemoryPanel } from "@/components/features/mastery-path/memory/MemoryPanel";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

/**
 * Coach tab inside the mastery-path nav.
 *
 * Renders the standalone `/student/coach` Learner Profile surface
 * (Patterns / Rhythms / Calibration / cohort comparison / tone +
 * pause settings) and, below it, the full agent-memory CRUD panel.
 *
 * Why memory lives here: the mastery-path Coach tab is the natural
 * home for "what Atlas knows about you" — both the patterns Coach
 * surfaces and the memory entries it reads + writes. The previous
 * standalone /mastery-path/memory tab was hidden from TabNav anyway,
 * and folding the panel under Coach removes the duplicate surface.
 *
 * Course context is only used for the auth + enrollment guard;
 * learner-profile signals are student-level, not course-scoped, but
 * memory entries are filtered to (courseId OR courseId=null) so the
 * panel here surfaces both course-specific and global memory.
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

  const memoryRows = await db.agentMemory.findMany({
    where: {
      studentId: session.user.id,
      deletedAt: null,
      OR: [{ courseId: enrollment.courseId }, { courseId: null }],
    },
    orderBy: [{ updatedAt: "desc" }],
    take: 100,
    select: {
      id: true,
      type: true,
      content: true,
      source: true,
      confidence: true,
      courseId: true,
      updatedAt: true,
    },
  });

  return (
    <div className="space-y-8">
      <StudentCoachPage />

      <section className="space-y-4">
        <header className="rounded-2xl border bg-card p-6 shadow-sm">
          <h2 className="text-xl font-semibold">What Atlas knows about you</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Facts Atlas remembers across sessions. Edit anything wrong, or
            delete what you&apos;d rather it forget.
          </p>
        </header>
        <MemoryPanel
          courseId={enrollment.courseId}
          initialEntries={memoryRows.map((r) => ({
            ...r,
            updatedAt: r.updatedAt.toISOString(),
          }))}
        />
      </section>
    </div>
  );
}
