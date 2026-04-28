import { format, formatDistanceToNow, subDays } from "date-fns";
import { Activity, CheckCircle2, Clock, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";
import { PromptCandidateActions } from "@/components/features/ops/learning-loop/PromptCandidateActions";

export const dynamic = "force-dynamic";

function n(x: unknown): number {
  if (typeof x === "number") return x;
  if (typeof x === "bigint") return Number(x);
  if (x && typeof x === "object" && "toNumber" in x) {
    return (x as { toNumber: () => number }).toNumber();
  }
  return Number(x) || 0;
}

function formatUsd(v: number): string {
  if (v >= 1) return `$${v.toFixed(2)}`;
  if (v >= 0.01) return `$${v.toFixed(4)}`;
  return `$${v.toFixed(6)}`;
}

export default async function OpsLearningLoopPage() {
  const since7 = subDays(new Date(), 7);
  const since30 = subDays(new Date(), 30);

  const [pending, promotedThisWeek, recentPromotions, runs7d, runs30dByAgent] =
    await Promise.all([
      db.promptCandidate.findMany({
        where: { promotedAt: null, retiredAt: null },
        orderBy: { generatedAt: "desc" },
        take: 25,
      }),
      db.promptCandidate.count({
        where: { promotedAt: { gte: since7 } },
      }),
      db.promptCandidate.findMany({
        where: { promotedAt: { not: null } },
        orderBy: { promotedAt: "desc" },
        take: 10,
      }),
      db.evalRun.aggregate({
        where: { scoredAt: { gte: since7 } },
        _count: { id: true },
        _sum: { inputTokens: true, outputTokens: true, estimatedCost: true },
      }),
      db.evalRun.groupBy({
        by: ["agentId"],
        where: { scoredAt: { gte: since30 } },
        _count: { id: true },
      }),
    ]);

  // Pass rate per agent (last 30d). groupBy can't compute conditionals so do
  // a second pass with a manual count.
  const passByAgent = await db.evalRun.groupBy({
    by: ["agentId"],
    where: { scoredAt: { gte: since30 }, passed: true },
    _count: { id: true },
  });
  const passMap = new Map(passByAgent.map((r) => [r.agentId, r._count.id]));

  // Active prompt id per agent (most-recent promoted, not retired) for
  // a quick cross-reference column.
  const actives = await db.promptCandidate.findMany({
    where: { promotedAt: { not: null }, retiredAt: null },
    select: { id: true, agentId: true, promotedAt: true, evalScore: true },
  });
  const activeByAgent = new Map(actives.map((a) => [a.agentId, a]));

  const totalRuns7d = runs7d._count.id;
  const totalTokens7d = n(runs7d._sum.inputTokens) + n(runs7d._sum.outputTokens);
  const totalCost7d = n(runs7d._sum.estimatedCost);

  return (
    <>
      <PageHeader
        title="Learning Loop"
        description="Phase 12 — eval-driven prompt + retrieval + policy tuning. Pillar 1 ready; Pillars 2 + 3 pending follow-up PRs."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 mb-6">
        <StatCard
          label="Pending review"
          value={String(pending.length)}
          icon={Clock}
          trend={{
            value: pending.length > 0 ? "needs attention" : "all clear",
            positive: pending.length === 0,
          }}
        />
        <StatCard
          label="Promoted · 7d"
          value={String(promotedThisWeek)}
          icon={CheckCircle2}
          trend={{ value: "across all agents", positive: true }}
        />
        <StatCard
          label="Eval runs · 7d"
          value={totalRuns7d.toLocaleString()}
          icon={Activity}
          trend={{
            value: `${totalTokens7d.toLocaleString()} tokens`,
            positive: true,
          }}
        />
        <StatCard
          label="Eval spend · 7d"
          value={formatUsd(totalCost7d)}
          icon={Sparkles}
          trend={{ value: "harness only", positive: true }}
        />
      </div>

      {/* ── Pillar 1: Prompt Optimization ────────────────────────────────── */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="font-medium">
            Pillar 1 — Prompt optimization
          </CardTitle>
          <CardDescription>
            Pending PromptCandidates from the meta-prompter. Promote ships
            the prompt to every councilCall for that agent within 60 seconds.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {pending.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">
              No candidates waiting for review. The nightly cron will run at
              05:00 UTC and queue any agents whose recent eval runs failed
              ≥2 fixtures.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground text-left">
                  <th className="pb-1">Agent</th>
                  <th className="pb-1">Generated</th>
                  <th className="pb-1 tabular-nums text-right">Eval pass</th>
                  <th className="pb-1 tabular-nums text-right">vs incumbent</th>
                  <th className="pb-1 tabular-nums text-right">Cost / call</th>
                  <th className="pb-1">Rationale</th>
                  <th className="pb-1 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {pending.map((c) => {
                  const incumbent = activeByAgent.get(c.agentId);
                  const incScore = incumbent?.evalScore ?? null;
                  const myScore = c.evalScore ?? null;
                  const delta =
                    myScore !== null && incScore !== null
                      ? myScore - incScore
                      : null;
                  return (
                    <tr key={c.id}>
                      <td className="py-1.5 font-mono text-xs">
                        {c.agentId}
                      </td>
                      <td className="py-1.5 text-xs text-muted-foreground">
                        {formatDistanceToNow(c.generatedAt, { addSuffix: true })}
                      </td>
                      <td className="py-1.5 tabular-nums text-right">
                        {myScore !== null
                          ? `${(myScore * 100).toFixed(1)}%`
                          : "—"}
                      </td>
                      <td className="py-1.5 tabular-nums text-right">
                        {delta !== null ? (
                          <Badge
                            variant={delta >= 0 ? "default" : "secondary"}
                            className="font-mono text-[10px]"
                          >
                            {delta >= 0 ? "+" : ""}
                            {(delta * 100).toFixed(1)}%
                          </Badge>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-1.5 tabular-nums text-right font-mono text-xs">
                        {c.evalCostUsd ? formatUsd(n(c.evalCostUsd)) : "—"}
                      </td>
                      <td className="py-1.5 text-xs text-muted-foreground max-w-md truncate">
                        {c.rationale}
                      </td>
                      <td className="py-1.5 text-right">
                        <PromptCandidateActions
                          candidateId={c.id}
                          agentId={c.agentId}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* ── Per-agent eval health ────────────────────────────────────────── */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="font-medium">Eval health (30d)</CardTitle>
          <CardDescription>
            Aggregated pass-rate per agent. Source: <code>eval_runs</code>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {runs30dByAgent.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">
              No eval runs in the last 30 days. Run{" "}
              <code className="text-xs">pnpm tsx scripts/jobs/nightly-eval.ts</code>{" "}
              to seed.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground text-left">
                  <th className="pb-1">Agent</th>
                  <th className="pb-1 tabular-nums text-right">Runs</th>
                  <th className="pb-1 tabular-nums text-right">Passes</th>
                  <th className="pb-1 tabular-nums text-right">Pass rate</th>
                  <th className="pb-1">Active prompt</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {runs30dByAgent
                  .sort((a, b) => a.agentId.localeCompare(b.agentId))
                  .map((row) => {
                    const passes = passMap.get(row.agentId) ?? 0;
                    const rate = row._count.id > 0 ? passes / row._count.id : 0;
                    const active = activeByAgent.get(row.agentId);
                    return (
                      <tr key={row.agentId}>
                        <td className="py-1.5 font-mono text-xs">{row.agentId}</td>
                        <td className="py-1.5 tabular-nums text-right">
                          {row._count.id}
                        </td>
                        <td className="py-1.5 tabular-nums text-right">{passes}</td>
                        <td className="py-1.5 tabular-nums text-right font-medium">
                          {(rate * 100).toFixed(1)}%
                        </td>
                        <td className="py-1.5 text-xs text-muted-foreground">
                          {active ? (
                            <span className="font-mono">
                              {active.id.slice(0, 12)}…
                            </span>
                          ) : (
                            <span className="italic">source-of-truth</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* ── Recent promotions ────────────────────────────────────────────── */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="font-medium">Recent promotions</CardTitle>
        </CardHeader>
        <CardContent>
          {recentPromotions.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">
              No promotions yet.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground text-left">
                  <th className="pb-1">Agent</th>
                  <th className="pb-1">Promoted</th>
                  <th className="pb-1">Source</th>
                  <th className="pb-1 tabular-nums text-right">Eval pass</th>
                  <th className="pb-1">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {recentPromotions.map((p) => (
                  <tr key={p.id}>
                    <td className="py-1.5 font-mono text-xs">{p.agentId}</td>
                    <td className="py-1.5 text-xs text-muted-foreground">
                      {p.promotedAt
                        ? format(p.promotedAt, "MMM d, HH:mm")
                        : "—"}
                    </td>
                    <td className="py-1.5 text-xs text-muted-foreground">
                      {p.generatedByAgent}
                    </td>
                    <td className="py-1.5 tabular-nums text-right">
                      {p.evalScore !== null
                        ? `${(p.evalScore * 100).toFixed(1)}%`
                        : "—"}
                    </td>
                    <td className="py-1.5">
                      {p.retiredAt ? (
                        <Badge variant="secondary">retired</Badge>
                      ) : (
                        <Badge variant="default">active</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* ── Pillar 2 placeholder ─────────────────────────────────────────── */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="font-medium text-muted-foreground">
            Pillar 2 — Retrieval weights{" "}
            <Badge variant="secondary" className="ml-2">
              next PR
            </Badge>
          </CardTitle>
          <CardDescription>
            Cosine/signal blend integration + Bayesian weight tuning. Schema
            and active-version cache land in PR-2 (Phase 12b). Until then,
            retrieval uses the magic-number constants compiled into{" "}
            <code>src/lib/services/retrieval.ts</code>.
          </CardDescription>
        </CardHeader>
      </Card>

      {/* ── Pillar 3 placeholder ─────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="font-medium text-muted-foreground">
            Pillar 3 — Phase-decision policy{" "}
            <Badge variant="secondary" className="ml-2">
              next PR
            </Badge>
          </CardTitle>
          <CardDescription>
            <code>PhaseDecisionOutcome</code> logging + override seam land in
            PR-3a; offline CQL trainer + ONNX inference in PR-3b once enough
            production decisions accumulate (~3 weeks post-launch).
          </CardDescription>
        </CardHeader>
      </Card>
    </>
  );
}
