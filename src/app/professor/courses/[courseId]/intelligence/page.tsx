/**
 * UX Wave 4 — Class Brain dashboard, full §20.1 redesign.
 *
 * Top row: predicted exam score distribution per upcoming assessment +
 * concepts at risk + misconception trending tag cloud.
 * Middle row: suggested in-lecture interventions (with Schedule action)
 * + at-risk students (anonymized; Reveal action audited).
 * Bottom: existing misconception heatmap (kept for now; W7 brings the
 * predictive cohort heatmap x-ray overlay).
 */

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import type { CohortSnapshotPayload } from "@/lib/types/cohort";
import { ScoreDistributionChart } from "@/components/features/professor/intelligence/ScoreDistributionChart";
import { ConceptsAtRiskList } from "@/components/features/professor/intelligence/ConceptsAtRiskList";
import { MisconceptionTagCloud } from "@/components/features/professor/intelligence/MisconceptionTagCloud";
import { InterventionScheduler } from "@/components/features/professor/intelligence/InterventionScheduler";
import { AtRiskStudentsListV2 } from "@/components/features/professor/intelligence/AtRiskStudentsListV2";
import { MisconceptionHeatmap } from "@/components/features/professor/intelligence/MisconceptionHeatmap";
import { ClassMisconceptionGrid } from "@/components/features/professor/misconception-heatmap";
import { CohortHeader } from "@/components/features/professor/intelligence/CohortHeader";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { EmptyState } from "@/components/layout/empty-state";

export const dynamic = "force-dynamic";

export default async function CourseIntelligencePage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, professorId: true, code: true, title: true },
  });
  if (!course) notFound();
  if (
    course.professorId !== session.user.id &&
    session.user.role !== "MASTERALP_STAFF"
  ) {
    notFound();
  }

  const latest = await db.cohortSnapshot.findFirst({
    where: { courseId },
    orderBy: { capturedAt: "desc" },
    select: {
      id: true,
      capturedAt: true,
      generatorVersion: true,
      studentN: true,
      payload: true,
    },
  });

  const payload = latest
    ? (latest.payload as unknown as CohortSnapshotPayload)
    : null;

  return (
    <div className="space-y-5">
      <header className="rounded-pebble border border-border bg-card p-6 shadow-depth-2 flex items-start gap-4">
        <AtlasMascot pose="thinking" size={64} accessory="magnifier" animate />
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Class Brain · {course.code}
          </p>
          <h1 className="page-title">{course.title}</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Cohort intelligence regenerated nightly. Click any tile to drill
            into the underlying evidence.
          </p>
        </div>
      </header>

      <CohortHeader
        courseId={courseId}
        capturedAt={latest?.capturedAt.toISOString() ?? null}
        studentN={latest?.studentN ?? null}
        generatorVersion={latest?.generatorVersion ?? null}
      />

      {!payload ? (
        <EmptyState
          mascot="lost"
          title="No snapshot yet"
          description="Click Refresh now above to generate the first Class Brain snapshot. It pulls cohort BKT, recent misconception memories, errorType frequencies, and upcoming assessments."
          bordered
        />
      ) : (
        <>
          {/* Top row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {payload.predictedScoreDistribution[0] ? (
              <ScoreDistributionChart
                data={{
                  assessmentTitle: payload.predictedScoreDistribution[0].assessmentTitle,
                  dueDate: payload.predictedScoreDistribution[0].dueDate,
                  bins: payload.predictedScoreDistribution[0].bins.map((b, i) => ({
                    min: i * 10,
                    max: i * 10 + 10,
                    count: (b as { count?: number }).count ?? 0,
                  })),
                  cohortMean: payload.predictedScoreDistribution[0].cohortMean,
                  cohortStdev: payload.predictedScoreDistribution[0].cohortStdev,
                  sevenDayDeltaMean: payload.predictedScoreDistribution[0].sevenDayDeltaMean,
                }}
              />
            ) : (
              <article className="rounded-card border border-dashed border-border bg-card p-5 shadow-depth-1 text-xs text-ink-muted">
                No upcoming assessment — distribution surfaces here once
                you create one.
              </article>
            )}
            <ConceptsAtRiskList concepts={payload.conceptsAtRisk} />
            <MisconceptionTagCloud clusters={payload.misconceptionClusters} />
          </div>

          {/* Middle row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <InterventionScheduler
              courseId={courseId}
              interventions={payload.suggestedInterventions}
              suppression={payload.strategistSuppressed ?? null}
            />
            <AtRiskStudentsListV2
              courseId={courseId}
              students={payload.atRiskStudents}
            />
          </div>

          {/* Bottom row — heatmap (kept; W7 adds predictive x-ray overlay) */}
          <MisconceptionHeatmap clusters={payload.misconceptionClusters} />

          {/* 2026-05 audit follow-up — the (concept × student) grid the
              audit called the "deal-closer screen". Cells count
              confident-wrong responses; clicking a cell drills in. */}
          <ClassMisconceptionGrid courseId={courseId} />

          <div className="rounded-tile border border-border bg-card p-3 text-[11px] text-ink-muted flex items-center gap-3 flex-wrap">
            <span>
              <span className="font-semibold text-ink-strong">
                {payload.signalCounts.memoryMisconceptions}
              </span>{" "}
              misconception memories
            </span>
            <span>·</span>
            <span>
              <span className="font-semibold text-ink-strong">
                {payload.signalCounts.errorTypeRecords}
              </span>{" "}
              classified errorType rows
            </span>
            <span>·</span>
            <span>generated {formatLatency(payload.generatedAt)}</span>
          </div>
        </>
      )}
    </div>
  );
}

function formatLatency(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
