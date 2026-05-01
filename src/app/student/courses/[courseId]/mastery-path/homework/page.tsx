import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { HomeworkClient } from "@/components/features/mastery-path/homework/HomeworkClient";
import { WorkAnalysisHistoryStrip } from "@/components/features/vision/WorkAnalysisHistoryStrip";
import { getWorkAnalysisHistory } from "@/lib/services/work-analysis/history";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

/**
 * UX Wave 3 — Homework page upgraded with §19.5 affordances:
 *   - Warm header card with mascot greeting
 *   - The existing HomeworkClient still owns the upload + analyze flow
 *   - WorkAnalysisHistoryStrip below shows the last 12 analyses with
 *     line-count badges and concept hints
 */
export default async function HomeworkPage({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true, course: { select: { title: true, code: true } } },
  });
  if (!enrollment) notFound();

  const [concepts, history] = await Promise.all([
    db.concept.findMany({
      where: { courseId },
      select: { id: true, name: true },
      orderBy: { sortOrder: "asc" },
    }),
    getWorkAnalysisHistory({
      studentId: session.user.id,
      courseId,
      limit: 12,
    }),
  ]);

  return (
    <div className="space-y-6">
      <header className="rounded-pebble border border-border bg-card p-6 shadow-depth-2 flex items-start gap-4">
        <AtlasMascot pose="focused" size={64} accessory="magnifier" animate />
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Photograph your homework · {enrollment.course.code}
          </p>
          <h1 className="page-title">Atlas reads your work line by line</h1>
          <p className="mt-1 text-sm text-ink-muted max-w-2xl">
            Snap a photo of each problem you tried. Atlas extracts the
            steps, tags each one with a concept, and surfaces wrong steps
            with a fix you can drill into. Past analyses live below.
          </p>
        </div>
      </header>

      <HomeworkClient courseId={courseId} concepts={concepts} />

      <WorkAnalysisHistoryStrip items={history} />
    </div>
  );
}
