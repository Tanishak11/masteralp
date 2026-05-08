import { format, formatDistanceToNow } from "date-fns";
import { Sparkles, Network, GitMerge, AlertCircle } from "lucide-react";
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

export const dynamic = "force-dynamic";

/**
 * Phase 15 — /ops/universal-skill-graph.
 *
 * Health surface for the Universal Skill Graph: how many universals
 * exist, how many links by source, pending review count, total rollups
 * computed, last cron run, and a recent stream of UNIVERSAL_PRIOR_APPLIED
 * events (to validate the onboarding boost is firing).
 */
export default async function OpsUniversalSkillGraphPage() {
  const [
    totalUniversals,
    linksBySource,
    pendingReview,
    totalRollups,
    lastCron,
    recentPriorApplied,
    topClusters,
  ] = await Promise.all([
    db.universalConcept.count(),
    db.universalConceptLink.groupBy({
      by: ["source"],
      _count: { _all: true },
    }),
    db.universalConceptLink.count({
      where: { reviewedAt: null, source: "embedding" },
    }),
    db.universalKnowledgeState.count(),
    db.learningEvent.findFirst({
      where: { type: "UNIVERSAL_ROLLUP_RECOMPUTED" },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, payload: true },
    }),
    db.learningEvent.findMany({
      where: { type: "UNIVERSAL_PRIOR_APPLIED" },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        createdAt: true,
        userId: true,
        courseId: true,
        conceptId: true,
        payload: true,
      },
    }),
    db.universalConcept.findMany({
      orderBy: { links: { _count: "desc" } },
      take: 20,
      select: {
        id: true,
        name: true,
        slug: true,
        _count: { select: { links: true, knowledgeStates: true } },
      },
    }),
  ]);

  const sourceCounts = new Map(
    linksBySource.map((row) => [row.source, row._count._all]),
  );
  const totalLinks = linksBySource.reduce((acc, r) => acc + r._count._all, 0);

  const lastCronPayload = lastCron?.payload as
    | {
        backfill?: { promotedToAutoLink?: number; borderlineLinksScanned?: number };
        rollup?: {
          studentsProcessed?: number;
          rollupsWritten?: number;
          rollupsDeleted?: number;
        };
      }
    | null
    | undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Universal Skill Graph"
        description="Phase 15 — cross-course memory: linker health, rollup freshness, onboarding-boost firing rate."
      />

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <StatCard
          label="Universal concepts"
          value={totalUniversals.toString()}
          icon={Network}
        />
        <StatCard
          label="Total links"
          value={totalLinks.toString()}
          icon={GitMerge}
        />
        <StatCard
          label="Pending review"
          value={pendingReview.toString()}
          icon={AlertCircle}
        />
        <StatCard
          label="Student rollups"
          value={totalRollups.toString()}
          icon={Sparkles}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Links by source</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <Badge variant="outline">
              embedding: {sourceCounts.get("embedding") ?? 0}
            </Badge>
            <Badge variant="outline">
              professor-confirmed: {sourceCounts.get("professor-confirmed") ?? 0}
            </Badge>
            <Badge variant="outline">
              manual: {sourceCounts.get("manual") ?? 0}
            </Badge>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Last cron run</CardTitle>
        </CardHeader>
        <CardContent className="text-xs space-y-1">
          {lastCron ? (
            <>
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">When:</span>
                <span
                  className="font-medium"
                  title={format(lastCron.createdAt, "PPpp")}
                >
                  {formatDistanceToNow(lastCron.createdAt, { addSuffix: true })}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
                <span>
                  Backfill scanned:{" "}
                  <span className="text-foreground tabular-nums">
                    {lastCronPayload?.backfill?.borderlineLinksScanned ?? 0}
                  </span>
                </span>
                <span>·</span>
                <span>
                  Promoted:{" "}
                  <span className="text-foreground tabular-nums">
                    {lastCronPayload?.backfill?.promotedToAutoLink ?? 0}
                  </span>
                </span>
                <span>·</span>
                <span>
                  Students processed:{" "}
                  <span className="text-foreground tabular-nums">
                    {lastCronPayload?.rollup?.studentsProcessed ?? 0}
                  </span>
                </span>
                <span>·</span>
                <span>
                  Rollups written:{" "}
                  <span className="text-foreground tabular-nums">
                    {lastCronPayload?.rollup?.rollupsWritten ?? 0}
                  </span>
                </span>
              </div>
            </>
          ) : (
            <p className="text-muted-foreground">
              Cron has not run yet. Daily schedule is 03:00 UTC.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">
            Top universals by member count (top 20)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {topClusters.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No universal concepts yet. Run the bootstrap script.
            </p>
          ) : (
            topClusters.map((c) => (
              <div
                key={c.id}
                className="flex items-center gap-3 text-xs px-2 py-1 rounded hover:bg-muted/50"
              >
                <span className="font-medium truncate flex-1 min-w-0">
                  {c.name}
                </span>
                <span className="text-muted-foreground tabular-nums w-20">
                  {c._count.links} links
                </span>
                <span className="text-muted-foreground tabular-nums w-24">
                  {c._count.knowledgeStates} students
                </span>
                <code className="text-[10px] text-muted-foreground">
                  {c.slug}
                </code>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">
            Recent UNIVERSAL_PRIOR_APPLIED events (last 50)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {recentPriorApplied.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No onboarding boost has fired yet. Either no students have
              new-concept first-attempts since the rollup populated, or the
              borderline links are all unconfirmed.
            </p>
          ) : (
            recentPriorApplied.map((e) => {
              const p = e.payload as {
                pPriorApplied?: number;
                universalPKnown?: number;
                sourceConfidence?: number;
              } | null;
              return (
                <div
                  key={e.id}
                  className="flex items-center gap-3 text-xs px-2 py-1 rounded hover:bg-muted/50"
                >
                  <span className="text-muted-foreground tabular-nums w-20">
                    {formatDistanceToNow(e.createdAt, { addSuffix: false })}
                  </span>
                  <code className="text-[10px] text-muted-foreground truncate w-24">
                    {e.userId.slice(0, 12)}…
                  </code>
                  <code className="text-[10px] text-muted-foreground truncate w-32">
                    concept {e.conceptId?.slice(0, 12) ?? "—"}…
                  </code>
                  <span className="text-muted-foreground tabular-nums w-20">
                    pInit: {((p?.pPriorApplied ?? 0) * 100).toFixed(0)}%
                  </span>
                  <span className="text-muted-foreground tabular-nums w-24">
                    universal: {((p?.universalPKnown ?? 0) * 100).toFixed(0)}%
                  </span>
                  <span className="text-muted-foreground tabular-nums w-20">
                    conf: {((p?.sourceConfidence ?? 0) * 100).toFixed(0)}%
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
