import { format, formatDistanceToNow } from "date-fns";
import { Activity, Building2, Cable, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Phase 17 — /ops/lti.
 *
 * Registered platforms + launch / roster / grade activity. The
 * one-time onboarding step (admin adds an `LtiPlatform` row per
 * tenant) is a 17b UI; for now /ops surfaces the registered tenants
 * and lets the operator validate against runtime telemetry.
 */
export default async function OpsLtiPage() {
  const [platforms, launches24h, launches7d, recentLaunches, recentSyncs, recentGrades] =
    await Promise.all([
      db.ltiPlatform.findMany({
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          displayName: true,
          type: true,
          issuer: true,
          clientId: true,
          createdAt: true,
          university: { select: { name: true } },
          _count: { select: { launches: true } },
        },
      }),
      db.ltiLaunch.count({
        where: { createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
      }),
      db.ltiLaunch.count({
        where: { createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
      }),
      db.ltiLaunch.findMany({
        orderBy: { createdAt: "desc" },
        take: 30,
        select: {
          id: true,
          createdAt: true,
          contextTitle: true,
          ltiPlatform: { select: { displayName: true } },
          user: { select: { name: true, role: true } },
        },
      }),
      db.learningEvent.findMany({
        where: { type: "LTI_ROSTER_SYNCED" },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: { id: true, createdAt: true, courseId: true, payload: true },
      }),
      db.learningEvent.findMany({
        where: { type: "LTI_GRADE_PUSHED" },
        orderBy: { createdAt: "desc" },
        take: 30,
        select: { id: true, createdAt: true, courseId: true, payload: true },
      }),
    ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="LTI 1.3"
        description="Phase 17 — registered LMS tenants, launch / roster / grade telemetry."
      />

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <StatCard
          label="Registered platforms"
          value={platforms.length.toString()}
          icon={Building2}
        />
        <StatCard
          label="Launches (24h)"
          value={launches24h.toString()}
          icon={Activity}
        />
        <StatCard
          label="Launches (7d)"
          value={launches7d.toString()}
          icon={Cable}
        />
        <StatCard
          label="Total roster syncs"
          value={recentSyncs.length.toString()}
          icon={Users}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Registered LMS tenants</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {platforms.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No LMS tenants registered. Add an `LtiPlatform` row to enable
              launches from a Canvas / Blackboard / Moodle instance.
            </p>
          ) : (
            platforms.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-3 text-xs px-2 py-1 rounded hover:bg-muted/50"
              >
                <Badge variant="outline" className="text-[10px]">
                  {p.type}
                </Badge>
                <span className="font-medium truncate flex-1 min-w-0">
                  {p.displayName}
                </span>
                <span className="text-muted-foreground truncate w-40">
                  {p.university?.name ?? "—"}
                </span>
                <span className="text-muted-foreground tabular-nums w-20 text-right">
                  {p._count.launches} launches
                </span>
                <code className="text-[10px] text-muted-foreground truncate w-32">
                  {p.clientId.slice(0, 16)}…
                </code>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Recent launches (last 30)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {recentLaunches.length === 0 ? (
            <p className="text-xs text-muted-foreground">No launches yet.</p>
          ) : (
            recentLaunches.map((l) => (
              <div
                key={l.id}
                className="flex items-center gap-3 text-xs px-2 py-1 rounded hover:bg-muted/50"
              >
                <span
                  className="text-muted-foreground tabular-nums w-20"
                  title={format(l.createdAt, "PPpp")}
                >
                  {formatDistanceToNow(l.createdAt, { addSuffix: false })}
                </span>
                <Badge variant="outline" className="text-[10px]">
                  {l.user.role}
                </Badge>
                <span className="font-medium truncate w-32">{l.user.name}</span>
                <span className="text-muted-foreground truncate flex-1 min-w-0">
                  {l.contextTitle ?? "—"}
                </span>
                <span className="text-muted-foreground truncate w-32">
                  via {l.ltiPlatform.displayName}
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Recent AGS grade pushes (last 30)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {recentGrades.length === 0 ? (
            <p className="text-xs text-muted-foreground">No grade pushes yet.</p>
          ) : (
            recentGrades.map((g) => {
              const p = g.payload as {
                score?: number;
                maxScore?: number;
                success?: boolean;
                reason?: string;
              } | null;
              return (
                <div
                  key={g.id}
                  className="flex items-center gap-3 text-xs px-2 py-1 rounded hover:bg-muted/50"
                >
                  <span
                    className="text-muted-foreground tabular-nums w-20"
                    title={format(g.createdAt, "PPpp")}
                  >
                    {formatDistanceToNow(g.createdAt, { addSuffix: false })}
                  </span>
                  <Badge
                    variant={p?.success ? "default" : "outline"}
                    className="text-[10px]"
                  >
                    {p?.success ? "ok" : p?.reason ?? "?"}
                  </Badge>
                  <span className="text-muted-foreground tabular-nums w-24">
                    {(p?.score ?? 0).toFixed(0)}/{(p?.maxScore ?? 100).toFixed(0)}
                  </span>
                  <code className="text-[10px] text-muted-foreground truncate flex-1 min-w-0">
                    course {g.courseId?.slice(0, 12) ?? "?"}…
                  </code>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
