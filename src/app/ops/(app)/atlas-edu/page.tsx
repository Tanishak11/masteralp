import Link from "next/link";
import { format } from "date-fns";
import { Brain, Database, FlaskConical, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";
import { ModelVersionStatusPill } from "@/components/features/atlas-edu/ModelVersionStatusPill";

export const dynamic = "force-dynamic";

/**
 * Phase 20 — /ops/atlas-edu overview.
 *
 * Volume + lifecycle dashboard. Surfaces:
 *   - Capture state (env-gated; off by default).
 *   - Trace counts (total + last 7d).
 *   - Per-agent breakdown vs the 200-trace train gate.
 *   - Active + recent versions.
 *   - Recent shadow-eval runs.
 */
export default async function OpsAtlasEduPage() {
  const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const captureEnabled = process.env.ATLAS_EDU_TRACE_CAPTURE === "1";

  const [total, total7d, byAgent, versions, recentShadowRuns] = await Promise.all([
    db.agentTrainingTrace.count(),
    db.agentTrainingTrace.count({ where: { capturedAt: { gte: since7d } } }),
    db.agentTrainingTrace.groupBy({
      by: ["agentId"],
      _count: { _all: true },
      orderBy: { _count: { agentId: "desc" } },
    }),
    db.atlasEduModelVersion.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    db.atlasEduShadowEvalRun.findMany({
      orderBy: { ranAt: "desc" },
      take: 12,
      include: { modelVersion: { select: { name: true } } },
    }),
  ]);

  const active = versions.find((v) => v.status === "ACTIVE") ?? null;
  const TRAIN_GATE = 200;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Atlas-Edu-LM"
        description="Phase 20 — distillation pipeline + Modal-hosted serving + shadow eval."
      />

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <StatCard
          label="Total traces"
          value={total.toLocaleString()}
          icon={Database}
        />
        <StatCard label="Traces (7d)" value={total7d.toLocaleString()} icon={Brain} />
        <StatCard label="Versions" value={versions.length.toString()} icon={Sparkles} />
        <StatCard
          label="Capture"
          value={captureEnabled ? "On" : "Off"}
          icon={FlaskConical}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Per-agent volume vs train gate</CardTitle>
        </CardHeader>
        <CardContent>
          {byAgent.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {captureEnabled
                ? "No traces captured yet. Council calls populate this once they begin."
                : "Capture is off (set ATLAS_EDU_TRACE_CAPTURE=1 to enable)."}
            </p>
          ) : (
            <div className="space-y-2">
              {byAgent.map((row) => {
                const count = row._count._all;
                const pct = Math.min(100, (count / TRAIN_GATE) * 100);
                const ready = count >= TRAIN_GATE;
                return (
                  <div key={row.agentId} className="text-xs">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-medium">{row.agentId}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {count.toLocaleString()} / {TRAIN_GATE}
                        {ready && (
                          <Badge
                            variant="outline"
                            className="ml-2 text-[10px] border-emerald-500/40 text-emerald-400"
                          >
                            ready
                          </Badge>
                        )}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                      <div
                        className={`h-full ${ready ? "bg-emerald-500" : "bg-amber-500"}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm flex items-center justify-between">
            <span>Recent versions</span>
            <Link
              href="/ops/atlas-edu/model-versions"
              className="text-[11px] text-muted-foreground hover:underline"
            >
              all →
            </Link>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {versions.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No versions registered. POST /api/admin/atlas-edu/model-versions once
              the first SFT run completes.
            </p>
          ) : (
            <div className="space-y-1">
              {versions.map((v) => (
                <div key={v.id} className="flex items-center gap-3 text-xs">
                  <ModelVersionStatusPill status={v.status} />
                  <span className="font-mono">{v.name}</span>
                  <span className="text-muted-foreground">{v.baseModel}</span>
                  <span className="text-muted-foreground ml-auto tabular-nums">
                    {format(v.createdAt, "MMM d, yyyy")}
                  </span>
                </div>
              ))}
            </div>
          )}
          {active && (
            <p className="text-[11px] text-muted-foreground mt-3">
              ACTIVE: <span className="font-mono">{active.name}</span> — promoted{" "}
              {active.promotedAt ? format(active.promotedAt, "PPp") : "—"}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm flex items-center justify-between">
            <span>Recent shadow-eval runs</span>
            <Link
              href="/ops/atlas-edu/shadow-evals"
              className="text-[11px] text-muted-foreground hover:underline"
            >
              all →
            </Link>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {recentShadowRuns.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No shadow eval runs yet. POST /api/admin/atlas-edu/shadow-eval to
              kick one against an existing version.
            </p>
          ) : (
            <ul className="space-y-1 text-xs">
              {recentShadowRuns.map((r) => (
                <li key={r.id} className="flex items-center gap-3">
                  <span className="text-muted-foreground tabular-nums w-32 shrink-0">
                    {format(r.ranAt, "MMM d HH:mm")}
                  </span>
                  <Badge variant="outline" className="text-[10px] font-mono">
                    {r.modelVersion.name}
                  </Badge>
                  <span className="font-medium truncate">{r.agentId}</span>
                  <span className="text-muted-foreground truncate flex-1 min-w-0">
                    {r.fixtureName}
                  </span>
                  <span className="text-muted-foreground tabular-nums w-24 text-right">
                    Δ {r.passDelta === null ? "err" : Number(r.passDelta).toFixed(2)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
