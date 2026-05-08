import { format, formatDistanceToNow } from "date-fns";
import { Activity, AlertCircle, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";
import type { CohortSnapshotPayload } from "@/lib/types/cohort";

export const dynamic = "force-dynamic";

/**
 * Phase 13 — /ops/cohort-intelligence.
 *
 * Per-course freshness + manual-refresh load. Last 50 snapshots across
 * all courses. Aggregate cost summary (where costUsd was recorded).
 */
export default async function OpsCohortIntelligencePage() {
  const [snapshots, manualRefreshes24h, last24hCount, totalCost7d] =
    await Promise.all([
      db.cohortSnapshot.findMany({
        orderBy: { capturedAt: "desc" },
        take: 50,
        select: {
          id: true,
          courseId: true,
          capturedAt: true,
          generatorVersion: true,
          studentN: true,
          latencyMs: true,
          costUsd: true,
          payload: true,
          course: { select: { code: true, title: true } },
        },
      }),
      db.learningEvent.count({
        where: {
          type: "COHORT_SNAPSHOT_GENERATED",
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
          payload: { path: ["triggeredBy"], equals: "manual" },
        },
      }),
      db.cohortSnapshot.count({
        where: {
          capturedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
      db.cohortSnapshot
        .aggregate({
          where: {
            capturedAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
          },
          _sum: { costUsd: true },
        })
        .then((agg) => Number(agg._sum.costUsd ?? 0)),
    ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cohort Intelligence"
        description="Phase 13 — Class Brain snapshot freshness + cost telemetry."
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard
          label="Snapshots (last 24h)"
          value={last24hCount.toString()}
          icon={Activity}
        />
        <StatCard
          label="Manual refreshes (24h)"
          value={manualRefreshes24h.toString()}
          icon={Sparkles}
        />
        <StatCard
          label="7-day cost"
          value={`$${totalCost7d.toFixed(2)}`}
          icon={AlertCircle}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">
            Most recent snapshots (last 50)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5">
          {snapshots.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No snapshots yet. The daily cron will start writing once at least
              one course has approved enrollments.
            </p>
          ) : (
            snapshots.map((s) => {
              const payload = s.payload as unknown as CohortSnapshotPayload;
              return (
                <div
                  key={s.id}
                  className="flex items-center gap-3 text-xs px-2 py-1.5 rounded hover:bg-muted/50"
                >
                  <Badge variant="outline" className="text-[10px]">
                    {s.course.code}
                  </Badge>
                  <span className="font-medium truncate flex-1 min-w-0">
                    {s.course.title}
                  </span>
                  <span className="text-muted-foreground tabular-nums w-12">
                    n={s.studentN}
                  </span>
                  <span className="text-muted-foreground tabular-nums w-20">
                    {payload.misconceptionClusters?.length ?? 0} clusters
                  </span>
                  <span className="text-muted-foreground tabular-nums w-20">
                    {payload.suggestedInterventions?.length ?? 0} ivns
                  </span>
                  <span className="text-muted-foreground tabular-nums w-16">
                    {s.latencyMs}ms
                  </span>
                  <span
                    className="text-muted-foreground shrink-0"
                    title={format(s.capturedAt, "PPpp")}
                  >
                    {formatDistanceToNow(s.capturedAt, { addSuffix: true })}
                  </span>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
