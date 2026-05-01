import { format, formatDistanceToNow } from "date-fns";
import { Activity, Bot, Clock, Users2 } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Phase 19 — /ops/peer-sessions.
 *
 * Volume + matching health: total / by-kind / waiting-now / 24h
 * activity, recent sessions table, abandoned-vs-graded ratio.
 */
export default async function OpsPeerSessionsPage() {
  const [
    totalSessions,
    byKind,
    waitingNow,
    sessions24h,
    sessions7d,
    byStatus,
    recent,
  ] = await Promise.all([
    db.peerSession.count(),
    db.peerSession.groupBy({
      by: ["kind"],
      _count: { _all: true },
    }),
    db.peerSession.count({ where: { status: "WAITING" } }),
    db.peerSession.count({
      where: { startedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
    }),
    db.peerSession.count({
      where: { startedAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
    }),
    db.peerSession.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    db.peerSession.findMany({
      orderBy: { startedAt: "desc" },
      take: 30,
      select: {
        id: true,
        kind: true,
        status: true,
        startedAt: true,
        pairedAt: true,
        endedAt: true,
        participantIds: true,
        course: { select: { code: true, title: true } },
        concept: { select: { name: true } },
      },
    }),
  ]);

  const kindMap = new Map(byKind.map((r) => [r.kind, r._count._all]));
  const statusMap = new Map(byStatus.map((r) => [r.status, r._count._all]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Peer sessions"
        description="Phase 19 — synthetic + 1:1 real-peer pairing telemetry."
      />

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <StatCard
          label="Total sessions"
          value={totalSessions.toString()}
          icon={Users2}
        />
        <StatCard
          label="Sessions (24h)"
          value={sessions24h.toString()}
          icon={Activity}
        />
        <StatCard
          label="Waiting now"
          value={waitingNow.toString()}
          icon={Clock}
        />
        <StatCard
          label="Synthetic (7d)"
          value={String(
            recent
              .filter(
                (s) =>
                  s.kind === "SYNTHETIC" &&
                  s.startedAt.getTime() >
                    Date.now() - 7 * 24 * 60 * 60 * 1000,
              )
              .length,
          )}
          icon={Bot}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Distribution</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <Badge variant="outline">SYNTHETIC: {kindMap.get("SYNTHETIC") ?? 0}</Badge>
            <Badge variant="outline">REAL: {kindMap.get("REAL") ?? 0}</Badge>
            <span className="text-muted-foreground">·</span>
            <Badge variant="outline">WAITING: {statusMap.get("WAITING") ?? 0}</Badge>
            <Badge variant="outline">ACTIVE: {statusMap.get("ACTIVE") ?? 0}</Badge>
            <Badge variant="outline">ENDED_OK: {statusMap.get("ENDED_OK") ?? 0}</Badge>
            <Badge variant="outline">
              ENDED_ABANDONED: {statusMap.get("ENDED_ABANDONED") ?? 0}
            </Badge>
            <span className="text-muted-foreground">·</span>
            <span className="text-muted-foreground">7d total: {sessions7d}</span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Recent sessions (last 30)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {recent.length === 0 ? (
            <p className="text-xs text-muted-foreground">No peer sessions yet.</p>
          ) : (
            recent.map((s) => {
              const tta =
                s.pairedAt && s.startedAt
                  ? Math.round(
                      (s.pairedAt.getTime() - s.startedAt.getTime()) / 1000,
                    )
                  : null;
              return (
                <div
                  key={s.id}
                  className="flex items-center gap-3 text-xs px-2 py-1 rounded hover:bg-muted/50"
                >
                  <span
                    className="text-muted-foreground tabular-nums w-20"
                    title={format(s.startedAt, "PPpp")}
                  >
                    {formatDistanceToNow(s.startedAt, { addSuffix: false })}
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    {s.kind}
                  </Badge>
                  <Badge variant="outline" className="text-[10px]">
                    {s.status}
                  </Badge>
                  <span className="text-muted-foreground truncate w-32">
                    {s.course?.code ?? "—"}
                  </span>
                  <span className="font-medium truncate flex-1 min-w-0">
                    {s.concept?.name ?? "—"}
                  </span>
                  <span className="text-muted-foreground tabular-nums w-20 text-right">
                    {tta !== null ? `tta ${tta}s` : "—"}
                  </span>
                  <span className="text-muted-foreground tabular-nums w-20 text-right">
                    {s.participantIds.length}p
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
