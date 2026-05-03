import { notFound, redirect } from "next/navigation";

import type { KnowledgeMapData, MapNode } from "@/lib/types/path";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { PrereqLadder } from "@/components/knowledge-map/PrereqLadder";
import { buildKnowledgeMap } from "@/lib/services/knowledge-map-builder";
import { buildPathViewModel } from "@/lib/services/path-view-model";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

/**
 * Map — the prereq ladder.
 *
 * The DAG-with-filters version (MapWithFilterChips + KnowledgeMap)
 * tried to do too many things at once. The user's mental model of
 * the Map is "a ladder that connects prerequisite topics that the
 * plan should revert back to" — i.e. the prereq chain promoted to
 * be the primary surface. That's exactly what `buildPrereqChain`
 * already produces; this page now simply renders it.
 *
 * Focus selection (the concept the ladder is centered on):
 *   1. Active plan step's `conceptId` (read from buildPathViewModel
 *      so the Map and Path always agree on what's being focused on).
 *   2. Lowest-prereqDepth `in_progress` concept on the map.
 *   3. Lowest-prereqDepth concept overall (the foundation).
 *
 * If the syllabus hasn't been parsed yet, the empty state falls back
 * to a calm "Atlas is studying" message.
 */
export default async function MapPage({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true, course: { select: { title: true, universityId: true } } },
  });
  if (!enrollment) notFound();

  let data;
  try {
    data = await buildKnowledgeMap({
      studentId: session.user.id,
      courseId: enrollment.courseId,
    });
  } catch (err) {
    logger.error("/map: builder failed", {
      userId: session.user.id,
      courseId: enrollment.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return <MapErrorState />;
  }

  if (data.nodes.length === 0) {
    return <MapEmptyState />;
  }

  // The Path tab and the Map tab agree on the focus concept by
  // calling the same view-model builder. Director cache makes the
  // second call cheap (<50ms warm). On failure, fall back to the
  // most-relevant in-progress node.
  let activeFocusConceptId: string | null = null;
  try {
    const vm = await buildPathViewModel({
      studentId: session.user.id,
      courseId: enrollment.courseId,
      universityId: enrollment.course.universityId,
    });
    activeFocusConceptId = vm.hero.conceptId ?? null;
  } catch (err) {
    logger.warn("/map: path-view-model lookup failed; falling back", {
      userId: session.user.id,
      courseId: enrollment.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  const focusConceptId = pickFocus(data, activeFocusConceptId);

  return (
    <div className="flex flex-col gap-6 px-4">
      <header className="flex items-baseline justify-between">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
            Map
          </p>
          <h1 className="text-[var(--type-h1,24px)] font-medium tracking-tight">
            How {enrollment.course.title} fits together
          </h1>
        </div>
        <p className="text-sm text-muted-foreground tabular-nums">
          {data.nodes.length} concepts · {data.edges.length} prerequisites
        </p>
      </header>

      <PrereqLadder
        data={data}
        courseId={enrollment.courseId}
        focusConceptId={focusConceptId}
      />
    </div>
  );
}

function pickFocus(
  data: KnowledgeMapData,
  activeFocusConceptId: string | null,
): string | null {
  if (activeFocusConceptId) {
    const exists = data.nodes.some(
      (n) => n.conceptId === activeFocusConceptId,
    );
    if (exists) return activeFocusConceptId;
  }
  const inProgress = pickLowestDepth(
    data.nodes.filter((n) => n.masteryState === "in_progress"),
  );
  if (inProgress) return inProgress.conceptId;
  const anyNode = pickLowestDepth(data.nodes);
  return anyNode?.conceptId ?? null;
}

function pickLowestDepth(nodes: MapNode[]): MapNode | null {
  if (nodes.length === 0) return null;
  return nodes.reduce((acc, n) =>
    n.prereqDepth < acc.prereqDepth ? n : acc,
  );
}

function MapEmptyState() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
        Map
      </p>
      <h1 className="text-[var(--type-hero,32px)] font-medium tracking-tight">
        Atlas is studying.
      </h1>
      <p className="max-w-md text-balance text-muted-foreground">
        Once the syllabus is parsed, every topic and prerequisite will appear
        here. Check back after your professor uploads the syllabus.
      </p>
    </div>
  );
}

function MapErrorState() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
        Map
      </p>
      <h1 className="text-[var(--type-hero,32px)] font-medium tracking-tight">
        Atlas hit a snag.
      </h1>
      <p className="max-w-md text-balance text-muted-foreground">
        We couldn&apos;t build the map this time. Refresh in a moment — your
        progress is safe.
      </p>
    </div>
  );
}
