import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

/**
 * Today 100× — STUB (P1).
 *
 * The previous Today (TodayHero / ThreeReasonsRow / ResumeTutorCard /
 * MountainPreviewCard) was deleted in P1 along with the rest of the
 * Atlas Mountain era code. The new Today — date-framed front door with
 * YesterdayCard, prediction sentence, Horizon, pre-lecture banner, and
 * re-engagement patterns (Pillar 1 + 10) — lands in P17.
 *
 * This stub preserves the route and auth so the tab nav still works.
 */
export default async function TodayPage({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true, course: { select: { title: true } } },
  });
  if (!enrollment) notFound();

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <p className="text-[var(--type-body-sm,14px)] uppercase tracking-[0.18em] text-muted-foreground">
        Today
      </p>
      <h1 className="text-[var(--type-hero,32px)] font-medium tracking-tight">
        Coming next.
      </h1>
      <p className="max-w-md text-balance text-muted-foreground">
        Today becomes Atlas&apos;s daily front door — yesterday&apos;s recap,
        today&apos;s single decision, and the week ahead.
      </p>
    </div>
  );
}
