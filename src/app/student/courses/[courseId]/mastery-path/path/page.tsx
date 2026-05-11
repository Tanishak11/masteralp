import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { AskSummoner } from "@/components/path/AskSummoner";
import { FiveDayStrip } from "@/components/path/FiveDayStrip";
import { HorizonStrip } from "@/components/path/HorizonStrip";
import { PathHero } from "@/components/path/PathHero";
import { SessionStages } from "@/components/path/SessionStages";
import { buildPathViewModel } from "@/lib/services/path-view-model";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ game?: string }>;
};

/**
 * Path page — today's session ritual.
 *
 * Four sections, top to bottom:
 *   1. PathHero       — the action ("what to do, why, Start").
 *   2. FiveDayStrip   — V3 rolling 1–5 day plan, hidden when there's
 *                       only today on the recommendation.
 *   3. SessionStages  — the three stages of the upcoming session
 *                       (warm / focus / apply) + the visible endpoint
 *                       ("when you finish, you're ready for X").
 *   4. HorizonStrip   — what's coming this week (lectures + deadlines).
 *
 * AtlasBar / MemoryWhisper were removed from this page: chat lives on
 * the Tutor tab; memory previews live on Coach. The only chat affordance
 * here is AskSummoner (⌘K), invisible until invoked.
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
      {/* Section 1 — the action. */}
      <PathHero vm={vm} courseId={enrollment.courseId} />

      {/* Section 2 — V3 rolling 1–5 day plan. Hidden when there's only today. */}
      <FiveDayStrip plan={vm.plan ?? null} />

      {/* Section 3 — the three stages of this session + the endpoint. */}
      <SessionStages
        stages={vm.hero.stages ?? []}
        endpointText={vm.hero.endpointText}
      />

      {/* Section 4 — week ahead (lectures + deadlines, merged). */}
      <HorizonStrip items={vm.horizon} />

      {/* Floating Ask summoner — global affordance (⌘K). */}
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
