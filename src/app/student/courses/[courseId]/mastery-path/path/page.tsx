import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { AtlasBar } from "@/components/atlas-tutor/AtlasBar";
import { AskSummoner } from "@/components/path/AskSummoner";
import { HorizonStrip } from "@/components/path/HorizonStrip";
import { MemoryWhisper } from "@/components/path/MemoryWhisper";
import { PathHero } from "@/components/path/PathHero";
import { buildPathViewModel } from "@/lib/services/path-view-model";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ game?: string }>;
};

/**
 * Path page (P3) — the calm hub.
 *
 * What lives here today:
 *   - Auth + enrollment guard.
 *   - Hard-404 short-circuit on `?game=1` (Atlas Mountain mini-game removed).
 *   - PathHero — the single hero card with adaptive copy + feeling
 *     word + start CTA + Why-this affordance.
 *
 * What lands in subsequent phases (rendered below the hero):
 *   - P4: full Reasoning Drawer (drawer Sheet + sparkline + counterfactual)
 *   - P5: Atlas chatbot bar
 *   - P6: Horizon strip + Memory whisper + Ask summoner
 *
 * Error handling: when the intelligence layer fails (typically because
 * the student has no enrollment data yet), we render a calm placeholder
 * rather than crashing — Path must always show *something*.
 */
export default async function PathPage({ params, searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const sp = await searchParams;
  if (sp.game === "1") notFound(); // Atlas Mountain mini-game removed.

  const { courseId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: {
      courseId: true,
      course: { select: { title: true, universityId: true } },
    },
  });
  if (!enrollment) notFound();

  let vm;
  try {
    vm = await buildPathViewModel({
      studentId: session.user.id,
      courseId: enrollment.courseId,
      universityId: enrollment.course.universityId,
    });
  } catch (err) {
    logger.error("path/page: view-model build failed", {
      userId: session.user.id,
      courseId: enrollment.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return <PathErrorState courseTitle={enrollment.course.title} />;
  }

  return (
    <div className="flex flex-col gap-12 pb-24">
      <PathHero vm={vm} courseId={enrollment.courseId} />

      {/* Atlas chatbot bar — the second-thing on the page (plan §3.2). */}
      <div className="mx-auto w-full max-w-2xl px-4">
        <AtlasBar
          courseId={enrollment.courseId}
          conceptId={vm.hero.conceptId ?? null}
        />
      </div>

      {/* Horizon — week-ahead strip (plan §3 Part 3). */}
      <HorizonStrip items={vm.horizon} />

      {/* Memory whisper — single quiet card (plan §3 Part 4). */}
      <MemoryWhisper entry={vm.topMemoryEntry} courseId={enrollment.courseId} />

      {/* Floating Ask summoner — global affordance (plan §3 Part 6 + §8.6). */}
      <AskSummoner courseId={enrollment.courseId} />
    </div>
  );
}

function PathErrorState({ courseTitle }: { courseTitle: string }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
        Path
      </p>
      <h1 className="text-[var(--type-hero,32px)] font-medium tracking-tight">
        Atlas is taking a breath.
      </h1>
      <p className="max-w-md text-balance text-muted-foreground">
        We hit a snag building your plan for {courseTitle}. Try refreshing in a
        moment — your progress is safe.
      </p>
    </div>
  );
}
