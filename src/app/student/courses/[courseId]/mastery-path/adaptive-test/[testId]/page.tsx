import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { readSnapshot } from "@/lib/services/adaptive-test";
import { AdaptiveTestPlayer } from "@/components/features/mastery-path/adaptive-test/AdaptiveTestPlayer";
import { AdaptiveTestPanels } from "@/components/features/adaptive-test/AdaptiveTestPanels";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string; testId: string }> };

/**
 * UX Wave 3 — Adaptive test surface upgraded with §19.10 affordances:
 *   - SE thermometer at the bottom of the player
 *   - Difficulty trajectory mini-graph
 *   - "Stop early" affordance once SE crosses target
 *
 * The legacy AdaptiveTestPlayer remains the question-rendering shell;
 * the new affordances are stacked beside / below it via
 * AdaptiveTestPanels (a thin client wrapper that polls the snapshot
 * each time the player advances).
 */
export default async function AdaptiveTestPage({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId, testId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true },
  });
  if (!enrollment) notFound();

  const snapshot = await readSnapshot(testId, session.user.id);
  if (!snapshot) notFound();

  const exitHref = `/student/courses/${courseId}/mastery-path/today`;

  return (
    <div className="container mx-auto py-8 space-y-6">
      <AdaptiveTestPlayer
        initialSnapshot={snapshot}
        testId={testId}
        exitHref={exitHref}
      />
      <AdaptiveTestPanels
        testId={testId}
        initialSnapshot={{
          seCurrent: snapshot.seCurrent,
          targetSE: snapshot.targetSE,
          abilityCurrent: snapshot.abilityCurrent,
          itemsServed: snapshot.itemsServed.map((it, i) => ({
            index: i + 1,
            difficulty: it.irt.b,
            correct: it.isCorrect,
          })),
          status: snapshot.status,
        }}
        exitHref={exitHref}
      />
    </div>
  );
}
