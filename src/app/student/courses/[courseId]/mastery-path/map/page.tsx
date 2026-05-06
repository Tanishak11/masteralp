import { notFound, redirect } from "next/navigation";

import type { KnowledgeMapData, MapNode } from "@/lib/types/path";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { KnowledgeMap } from "@/components/knowledge-map/KnowledgeMap";
import { MapModeToggle, type MapMode } from "@/components/knowledge-map/MapModeToggle";
import { PrereqLadder } from "@/components/knowledge-map/PrereqLadder";
import { buildKnowledgeMap } from "@/lib/services/knowledge-map-builder";
import { buildPathViewModel } from "@/lib/services/path-view-model";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ view?: string }>;
};

/**
 * Map — the subject view, with two modes the student can flip between
 * via a segmented control:
 *
 *   - **Graph** (default) — the full prereq DAG, every concept laid out
 *     left-to-right by depth. Click a node to open the ConceptSheet
 *     with mastery / prereqs / dependents / practice CTA.
 *   - **Staircase** — the foundation-first ladder centered on the
 *     active plan step's concept (or the lowest-mastery in-progress
 *     concept as fallback). Each rung gets a Practice CTA.
 *
 * Mode is held in the URL `?view=` param so it's bookmarkable and
 * server-rendered on first paint.
 */
export default async function MapPage({ params, searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;
  const sp = await searchParams;
  const mode: MapMode = sp.view === "staircase" ? "staircase" : "graph";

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

  // Staircase mode picks a focus concept from the Path view-model so
  // Map + Path agree on what the student is centered on. Graph mode
  // doesn't need this — every concept is rendered.
  let focusConceptId: string | null = null;
  if (mode === "staircase") {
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
    focusConceptId = pickFocus(data, activeFocusConceptId);
  }

  return (
    <div className="flex flex-col gap-6 px-4">
      <header className="flex items-baseline justify-between gap-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
            Map
          </p>
          <h1 className="text-[var(--type-h1,24px)] font-medium tracking-tight">
            How {enrollment.course.title} fits together
          </h1>
        </div>
        <div className="flex items-baseline gap-4">
          <p className="hidden text-sm text-muted-foreground tabular-nums sm:block">
            {data.nodes.length} concepts · {data.edges.length} prerequisites
          </p>
          <MapModeToggle currentMode={mode} />
        </div>
      </header>

      {mode === "graph" ? (
        <KnowledgeMap data={data} courseId={enrollment.courseId} />
      ) : (
        <PrereqLadder
          data={data}
          courseId={enrollment.courseId}
          focusConceptId={focusConceptId}
        />
      )}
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
