import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getPathPlan } from "@/lib/agents/path-planner-runner";
import { readCachedStrategicPlan } from "@/lib/services/strategic-plan";
import { JourneyPathClient } from "@/components/features/mastery-path/path/JourneyPathClient";
import { PlannerError } from "@/components/features/mastery-path/today/PlannerError";
import { WeekStrip } from "@/components/features/mastery-path/path/WeekStrip";
import { ExamRunway } from "@/components/features/mastery-path/path/ExamRunway";
import { buildJourneyViewModel } from "@/lib/services/path-view-model";
import { FilterBar, type PathFilter } from "@/components/features/path/FilterBar";
import { DensityToggle, type PathDensity } from "@/components/features/path/DensityToggle";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ filter?: PathFilter; density?: PathDensity }>;
};

/**
 * UX Wave 2 — Path page upgraded with §19.2 affordances:
 * Week Strip + Exam Runway (existing, kept) above the JourneyPath
 * mountain, plus a sticky control row containing the new FilterBar
 * (URL-shareable concept filter) and DensityToggle (compact / spacious
 * / map). `?density=map` collapses the surrounding strip + sidebar so
 * the mountain takes the full bleed.
 */
export default async function PathPage({ params, searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;
  const sp = await searchParams;
  const filter: PathFilter = sp.filter ?? "all";
  const density: PathDensity = sp.density ?? "spacious";

  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: {
      courseId: true,
      course: { select: { title: true, universityId: true } },
    },
  });
  if (!enrollment) notFound();

  let plan;
  try {
    plan = await getPathPlan({
      studentId: session.user.id,
      courseId: enrollment.courseId,
      universityId: enrollment.course.universityId,
    });
  } catch (err) {
    logger.error("Path page: planner failed", {
      userId: session.user.id,
      courseId: enrollment.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return <PlannerError courseName={enrollment.course.title} />;
  }

  const vm = await buildJourneyViewModel({
    studentId: session.user.id,
    courseId: enrollment.courseId,
    planPayload: plan.payload,
  });

  const strategic = await readCachedStrategicPlan({
    studentId: session.user.id,
    courseId: enrollment.courseId,
  });

  // Compute counts for the FilterBar chips from the planner's
  // mountain nodes so the chips render accurate numbers without an
  // additional DB roundtrip.
  const counts = computeFilterCounts(plan.payload.mountainNodes);

  const isMap = density === "map";

  return (
    <div className={isMap ? "fixed inset-0 z-30 bg-background" : "flex flex-col gap-5"}>
      {!isMap && (
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <FilterBar counts={counts} />
          <DensityToggle initial={density} />
        </header>
      )}

      {!isMap && strategic && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <WeekStrip
              plan={strategic.payload}
              weekStart={strategic.weekStart}
              source={strategic.source}
            />
          </div>
          <div className="lg:col-span-1">
            <ExamRunway plan={strategic.payload} />
          </div>
        </div>
      )}

      {isMap && (
        <div className="fixed top-3 right-3 z-40">
          <DensityToggle initial={density} />
        </div>
      )}

      <div
        className={
          isMap
            ? "absolute inset-0"
            : density === "compact"
              ? "rounded-pebble overflow-hidden"
              : ""
        }
        data-density={density}
        data-filter={filter}
      >
        <JourneyPathClient
          vm={vm}
          courseId={enrollment.courseId}
          source={plan.source}
          trace={plan.trace ?? null}
          role={session.user.role}
        />
      </div>
    </div>
  );
}

function computeFilterCounts(
  nodes: Array<{ mastery: number }>,
): Partial<Record<PathFilter, number>> {
  let mastered = 0;
  let below = 0;
  let review = 0;
  for (const n of nodes) {
    const m = n.mastery / 100;
    if (m >= 0.85) mastered += 1;
    else if (m < 0.7) below += 1;
    if (m >= 0.6 && m < 0.85) review += 1;
  }
  return { all: nodes.length, mastered, below, review };
}
