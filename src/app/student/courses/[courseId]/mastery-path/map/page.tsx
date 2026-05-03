import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { MapWithFilterChips } from "@/components/knowledge-map/MapWithFilterChips";
import { buildKnowledgeMap } from "@/lib/services/knowledge-map-builder";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

/**
 * Map (P7) — the Knowledge Map.
 *
 * Plan §4.5: every topic, every prereq edge, every exam-coverage
 * relationship laid out as one calm semantic graph of the course.
 *
 * What's live now (P7 MVP):
 *   - DAG built from SyllabusLessonConcept + ConceptPrerequisite +
 *     SyllabusKeyDateConcept + per-student ConceptMastery.
 *   - dagre auto-layout (left → right rank flow).
 *   - Custom ConceptNode (mastery-as-intensity, exam-coverage glow).
 *   - Hidden-by-default prereq edges that light up on node selection.
 *   - ConceptSheet on tap (mastery bar, exam coverage, two actions).
 *
 * Coming in P7e + P24:
 *   - MapFilterChips (All / Foundation / This week / Midterm 2 / Weak / Mastered)
 *   - Camera focus animation (smooth pan + 1.5x zoom; unfocused desaturate)
 *   - Time-axis lens (toggle to time-spent vs mastery)
 *   - Focus Walk mode (guided tour through prereq chain)
 *   - GET /api/mastery-path/map?examId=… (right now we call the builder
 *     directly from this server component for simplicity).
 *
 * The empty state — no concepts on the syllabus yet — falls back to a
 * calm haiku-grade message rather than a spinner or error.
 */
export default async function MapPage({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true, course: { select: { title: true } } },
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

  // Pillar 7 P-kmap/4 — surface aggregate study time across the
  // course right in the header. The per-node `timeSpentMs` data is
  // already on every MapNode (added in P-kmap/2); summing it here is
  // the cheapest way to give the student a felt sense of total
  // investment without re-querying the DB.
  const totalStudyMs = data.nodes.reduce(
    (acc, n) => acc + (n.timeSpentMs ?? 0),
    0,
  );
  const totalStudyMinutes = Math.round(totalStudyMs / 60_000);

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
        <div className="text-right">
          <p className="text-sm text-muted-foreground tabular-nums">
            {data.nodes.length} concepts · {data.edges.length} prerequisites
          </p>
          {totalStudyMinutes > 0 ? (
            <p
              className="mt-1 text-[11px] tabular-nums text-muted-foreground"
              data-testid="map-total-study-time"
            >
              {formatStudyTime(totalStudyMinutes)} studied across this course
            </p>
          ) : null}
        </div>
      </header>

      <MapWithFilterChips data={data} courseId={enrollment.courseId} />
    </div>
  );
}

function formatStudyTime(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (remainder === 0) return `${hours} hr${hours === 1 ? "" : "s"}`;
  return `${hours} hr ${remainder} min`;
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
