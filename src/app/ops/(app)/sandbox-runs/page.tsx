import { format, formatDistanceToNow } from "date-fns";
import {
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Activity,
  AlertCircle,
  DollarSign,
} from "lucide-react";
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
 * Phase 18 — /ops/sandbox-runs
 *
 * Recent SandboxRun rows + per-language summary tiles. Admin-only.
 */
export default async function OpsSandboxRunsPage() {
  const [recent, summaryRaw, last24hCount, errorCount] = await Promise.all([
    db.sandboxRun.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.sandboxRun.groupBy({
      by: ["language", "status"],
      _count: true,
      _avg: { runtimeMs: true, costUsd: true },
      where: {
        createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
    }),
    db.sandboxRun.count({
      where: {
        createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      },
    }),
    db.sandboxRun.count({
      where: {
        status: { in: ["error", "timeout"] },
        createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      },
    }),
  ]);

  const totalCost7d = summaryRaw.reduce(
    (acc, row) => acc + (row._avg.costUsd ?? 0) * row._count,
    0,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sandbox Runs"
        description="Phase 18 — code/math executions in the E2B sandbox."
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard label="Last 24h" value={last24hCount.toString()} icon={Activity} />
        <StatCard
          label="Errors / timeouts (24h)"
          value={errorCount.toString()}
          icon={AlertCircle}
        />
        <StatCard label="7-day cost" value={`$${totalCost7d.toFixed(2)}`} icon={DollarSign} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">7-day summary by language</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {summaryRaw.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No sandbox runs in the last 7 days.
            </p>
          ) : (
            summaryRaw.map((row) => (
              <div
                key={`${row.language}-${row.status}`}
                className="flex items-center justify-between text-xs"
              >
                <span className="font-mono">
                  {row.language} · {row.status}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {row._count} runs · avg {row._avg.runtimeMs?.toFixed(0) ?? 0}ms · $
                  {(row._avg.costUsd ?? 0).toFixed(4)}/run
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Recent runs (last 100)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No sandbox runs yet. Once a CODE-type question is answered, runs
              appear here.
            </p>
          ) : (
            recent.map((r) => <RunRow key={r.id} run={r} />)
          )}
        </CardContent>
      </Card>
    </div>
  );
}

type RunRowProps = {
  run: {
    id: string;
    userId: string;
    language: string;
    status: string;
    runtimeMs: number | null;
    costUsd: number | null;
    createdAt: Date;
    stderrPreview: string | null;
  };
};

function RunRow({ run }: RunRowProps) {
  const Icon =
    run.status === "success"
      ? CheckCircle2
      : run.status === "timeout"
        ? Clock
        : run.status === "error"
          ? AlertTriangle
          : XCircle;
  const color =
    run.status === "success"
      ? "text-emerald-500"
      : run.status === "timeout"
        ? "text-amber-500"
        : "text-rose-500";
  return (
    <div className="flex items-center gap-3 px-2 py-1.5 rounded hover:bg-muted/50 text-xs">
      <Icon className={`h-3.5 w-3.5 ${color} shrink-0`} />
      <Badge variant="outline" className="text-[10px] uppercase">
        {run.language}
      </Badge>
      <span className="text-muted-foreground tabular-nums w-16">
        {run.runtimeMs ?? "—"}ms
      </span>
      <span className="text-muted-foreground tabular-nums w-20">
        ${(run.costUsd ?? 0).toFixed(4)}
      </span>
      <span className="font-mono text-[10px] text-muted-foreground truncate flex-1">
        user:{run.userId.slice(0, 8)} · {run.id.slice(0, 8)}
      </span>
      <span className="text-muted-foreground shrink-0" title={format(run.createdAt, "PPpp")}>
        {formatDistanceToNow(run.createdAt, { addSuffix: true })}
      </span>
    </div>
  );
}
