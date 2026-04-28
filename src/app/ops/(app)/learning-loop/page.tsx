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
import { RetrievalWeightsActions } from "@/components/features/ops/learning-loop/RetrievalWeightsActions";
import { PhasePolicyActions } from "@/components/features/ops/learning-loop/PhasePolicyActions";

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

  const [
    pending,
    promotedThisWeek,
    recentPromotions,
    runs7d,
    runs30dByAgent,
    rwActive,
    rwPending,
    rwHistory,
    pdoCount7d,
    pdoUnjoinedCount,
    pdoOverrideCount,
    pdoByPhase,
    pdoOldest,
    ppActive,
    ppHistory,
    ppPending,
  ] = await Promise.all([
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
    db.retrievalWeights.findFirst({
      where: { promotedAt: { not: null }, retiredAt: null },
      orderBy: { promotedAt: "desc" },
    }),
    db.retrievalWeights.findMany({
      where: { promotedAt: null, retiredAt: null },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    db.retrievalWeights.findMany({
      orderBy: { version: "desc" },
      take: 10,
    }),
    db.phaseDecisionOutcome.count({
      where: { decisionAt: { gte: since7 } },
    }),
    db.phaseDecisionOutcome.count({
      where: { outcomeJoinedAt: null },
    }),
    db.phaseDecisionOutcome.count({
      where: {
        decisionAt: { gte: since7 },
        policyOverrideApplied: true,
      },
    }),
    db.phaseDecisionOutcome.groupBy({
      by: ["chosenPhase"],
      where: { decisionAt: { gte: since7 }, outcomeJoinedAt: { not: null } },
      _count: { id: true },
      _avg: { masteredWithinHours: true },
    }),
    db.phaseDecisionOutcome.findFirst({
      orderBy: { decisionAt: "asc" },
      select: { decisionAt: true },
    }),
    db.phasePolicyVersion.findFirst({
      where: { promotedAt: { not: null }, retiredAt: null },
      orderBy: { promotedAt: "desc" },
    }),
    db.phasePolicyVersion.findMany({
      orderBy: { version: "desc" },
      take: 10,
    }),
    db.phasePolicyVersion.findMany({
      where: { promotedAt: null, retiredAt: null },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  // Mastery-rate per phase (count of rows where masteredWithinHours not null
  // / total joined for that phase). groupBy can't compute conditionals.
  const pdoMasteryByPhase = await db.phaseDecisionOutcome.groupBy({
    by: ["chosenPhase"],
    where: {
      decisionAt: { gte: since7 },
      outcomeJoinedAt: { not: null },
      masteredWithinHours: { not: null },
    },
    _count: { id: true },
  });
  const pdoMasteryMap = new Map(
    pdoMasteryByPhase.map((r) => [r.chosenPhase, r._count.id]),
  );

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

      {/* ── Pillar 2: Retrieval weights ──────────────────────────────────── */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="font-medium">
            Pillar 2 — Retrieval weights
          </CardTitle>
          <CardDescription>
            Active blend constants for{" "}
            <code>retrieveChunks()</code>. Tuned weekly by the Latin-Hypercube
            optimizer over <code>scripts/eval/data/fixtures/retrieval/</code>.
            Promote / reject from the pending queue below.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {rwActive ? (
            <div className="mb-4">
              <p className="text-xs text-muted-foreground mb-1.5">
                Active version{" "}
                <Badge variant="default" className="font-mono ml-1">
                  v{rwActive.version}
                </Badge>{" "}
                — promoted{" "}
                {rwActive.promotedAt
                  ? formatDistanceToNow(rwActive.promotedAt, {
                      addSuffix: true,
                    })
                  : "—"}
                {rwActive.evalScore !== null
                  ? ` · recall@K=${(rwActive.evalScore * 100).toFixed(1)}%`
                  : ""}
              </p>
              <pre className="text-[11px] bg-muted/40 rounded p-3 overflow-x-auto font-mono">
                {JSON.stringify(rwActive.weights, null, 2)}
              </pre>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground py-2">
              No active row. Retrieval is using compiled defaults from{" "}
              <code>retrieval-weights.ts</code>.
            </p>
          )}

          <div className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Pending optimizer trials
          </div>
          {rwPending.length === 0 ? (
            <p className="text-sm text-muted-foreground py-2">
              No candidates waiting. The weekly tuner runs Sunday 06:00 UTC
              and queues any trial that beats baseline; if{" "}
              <code>scripts/eval/data/fixtures/retrieval/</code> is empty the
              cron skips.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground text-left">
                  <th className="pb-1">Version</th>
                  <th className="pb-1">Generated</th>
                  <th className="pb-1 tabular-nums text-right">α (signal)</th>
                  <th className="pb-1 tabular-nums text-right">β (cosine)</th>
                  <th className="pb-1 tabular-nums text-right">recall@K</th>
                  <th className="pb-1 tabular-nums text-right">Δ vs active</th>
                  <th className="pb-1 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rwPending.map((row) => {
                  const w = row.weights as Record<string, number> | null;
                  const alpha = w?.alphaSignal ?? null;
                  const beta = w?.betaCosine ?? null;
                  const activeWeights = rwActive?.weights as
                    | Record<string, number>
                    | null;
                  const activeScore = rwActive?.evalScore ?? null;
                  const delta =
                    row.evalScore !== null && activeScore !== null
                      ? row.evalScore - activeScore
                      : null;
                  return (
                    <tr key={row.id}>
                      <td className="py-1.5 font-mono text-xs">
                        v{row.version}
                      </td>
                      <td className="py-1.5 text-xs text-muted-foreground">
                        {formatDistanceToNow(row.createdAt, {
                          addSuffix: true,
                        })}
                      </td>
                      <td className="py-1.5 tabular-nums text-right font-mono text-xs">
                        {alpha !== null ? alpha.toFixed(3) : "—"}
                      </td>
                      <td className="py-1.5 tabular-nums text-right font-mono text-xs">
                        {beta !== null ? beta.toFixed(3) : "—"}
                      </td>
                      <td className="py-1.5 tabular-nums text-right">
                        {row.evalScore !== null
                          ? `${(row.evalScore * 100).toFixed(1)}%`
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
                      <td className="py-1.5 text-right">
                        <RetrievalWeightsActions
                          rowId={row.id}
                          version={row.version}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          <div className="mb-2 mt-6 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Version history
          </div>
          {rwHistory.length === 0 ? (
            <p className="text-sm text-muted-foreground py-2">—</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground text-left">
                  <th className="pb-1">Version</th>
                  <th className="pb-1">Created</th>
                  <th className="pb-1">Promoted</th>
                  <th className="pb-1">Retired</th>
                  <th className="pb-1 tabular-nums text-right">recall@K</th>
                  <th className="pb-1">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rwHistory.map((row) => (
                  <tr key={row.id}>
                    <td className="py-1.5 font-mono text-xs">v{row.version}</td>
                    <td className="py-1.5 text-xs text-muted-foreground">
                      {format(row.createdAt, "MMM d, HH:mm")}
                    </td>
                    <td className="py-1.5 text-xs text-muted-foreground">
                      {row.promotedAt
                        ? format(row.promotedAt, "MMM d, HH:mm")
                        : "—"}
                    </td>
                    <td className="py-1.5 text-xs text-muted-foreground">
                      {row.retiredAt ? format(row.retiredAt, "MMM d, HH:mm") : "—"}
                    </td>
                    <td className="py-1.5 tabular-nums text-right">
                      {row.evalScore !== null
                        ? `${(row.evalScore * 100).toFixed(1)}%`
                        : "—"}
                    </td>
                    <td className="py-1.5 text-xs text-muted-foreground max-w-md truncate">
                      {row.notes ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* ── Pillar 3: Phase-decision policy ──────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="font-medium">
            Pillar 3 — Phase-decision policy
          </CardTitle>
          <CardDescription>
            Every Tactician phase choice is logged with a state fingerprint;
            the 24h joiner cron patches it with the observed outcome. The
            offline CQL trainer at{" "}
            <code>scripts/jobs/train-phase-policy/</code> turns the joined
            corpus into a small policy network whose JSON weights live in
            the active PhasePolicyVersion row. Override fires when the
            policy's confidence beats the Tactician's by ≥0.10.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 mb-4">
            <StatCard
              label="Decisions · 7d"
              value={pdoCount7d.toLocaleString()}
              icon={Activity}
              trend={{
                value: pdoOldest?.decisionAt
                  ? `since ${format(pdoOldest.decisionAt, "MMM d")}`
                  : "no data",
                positive: true,
              }}
            />
            <StatCard
              label="Unjoined backlog"
              value={pdoUnjoinedCount.toLocaleString()}
              icon={Clock}
              trend={{
                value: pdoUnjoinedCount === 0 ? "all caught up" : "joiner pending",
                positive: pdoUnjoinedCount === 0,
              }}
            />
            <StatCard
              label="Override rate · 7d"
              value={
                pdoCount7d > 0
                  ? `${((pdoOverrideCount / pdoCount7d) * 100).toFixed(1)}%`
                  : "—"
              }
              icon={Sparkles}
              trend={{
                value: ppActive ? `policy v${ppActive.version} active` : "no policy",
                positive: ppActive !== null,
              }}
            />
            <StatCard
              label="Active policy"
              value={ppActive ? `v${ppActive.version}` : "—"}
              icon={CheckCircle2}
              trend={{
                value:
                  ppActive?.evalScore !== null && ppActive?.evalScore !== undefined
                    ? `eval ${(ppActive.evalScore * 100).toFixed(1)}%`
                    : "stub seam",
                positive: ppActive !== null,
              }}
            />
          </div>

          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Outcomes by phase (7d, joined only)
          </div>
          {pdoByPhase.length === 0 ? (
            <p className="text-sm text-muted-foreground py-2">
              No joined outcomes yet. The joiner cron at 05:15 UTC backfills
              rows older than 24h. Decisions accumulate as soon as the
              Director runs.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground text-left">
                  <th className="pb-1">Phase</th>
                  <th className="pb-1 tabular-nums text-right">Decisions</th>
                  <th className="pb-1 tabular-nums text-right">Mastery rate</th>
                  <th className="pb-1 tabular-nums text-right">
                    Mean hrs to mastery
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {pdoByPhase
                  .sort((a, b) => b._count.id - a._count.id)
                  .map((row) => {
                    const mastered = pdoMasteryMap.get(row.chosenPhase) ?? 0;
                    const masteryRate =
                      row._count.id > 0 ? mastered / row._count.id : 0;
                    return (
                      <tr key={row.chosenPhase}>
                        <td className="py-1.5 font-mono text-xs">
                          {row.chosenPhase}
                        </td>
                        <td className="py-1.5 tabular-nums text-right">
                          {row._count.id}
                        </td>
                        <td className="py-1.5 tabular-nums text-right">
                          {(masteryRate * 100).toFixed(1)}%
                        </td>
                        <td className="py-1.5 tabular-nums text-right">
                          {row._avg.masteredWithinHours !== null
                            ? row._avg.masteredWithinHours.toFixed(1)
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          )}

          <div className="mb-2 mt-6 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Pending policy versions
          </div>
          {ppPending.length === 0 ? (
            <p className="text-sm text-muted-foreground py-2">
              No untrained policies pending. Run the trainer at{" "}
              <code>scripts/jobs/train-phase-policy/train.py</code> once
              ≥10K joined decisions accumulate.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground text-left">
                  <th className="pb-1">Version</th>
                  <th className="pb-1">Created</th>
                  <th className="pb-1 tabular-nums text-right">Eval</th>
                  <th className="pb-1 tabular-nums text-right">Δ vs active</th>
                  <th className="pb-1">Notes</th>
                  <th className="pb-1 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {ppPending.map((row) => {
                  const activeScore = ppActive?.evalScore ?? null;
                  const delta =
                    row.evalScore !== null && activeScore !== null
                      ? row.evalScore - activeScore
                      : null;
                  return (
                    <tr key={row.id}>
                      <td className="py-1.5 font-mono text-xs">v{row.version}</td>
                      <td className="py-1.5 text-xs text-muted-foreground">
                        {formatDistanceToNow(row.createdAt, { addSuffix: true })}
                      </td>
                      <td className="py-1.5 tabular-nums text-right">
                        {row.evalScore !== null
                          ? `${(row.evalScore * 100).toFixed(1)}%`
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
                      <td className="py-1.5 text-xs text-muted-foreground max-w-md truncate">
                        {row.notes ?? "—"}
                      </td>
                      <td className="py-1.5 text-right">
                        <PhasePolicyActions rowId={row.id} version={row.version} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          <div className="mb-2 mt-6 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Policy version history
          </div>
          {ppHistory.length === 0 ? (
            <p className="text-sm text-muted-foreground py-2">
              No policy versions yet. The d3rlpy trainer ships in PR-3b once
              ~10K decisions are logged (≈3 weeks of production data).
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground text-left">
                  <th className="pb-1">Version</th>
                  <th className="pb-1">Created</th>
                  <th className="pb-1">Promoted</th>
                  <th className="pb-1">Retired</th>
                  <th className="pb-1 tabular-nums text-right">Eval</th>
                  <th className="pb-1">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {ppHistory.map((row) => (
                  <tr key={row.id}>
                    <td className="py-1.5 font-mono text-xs">v{row.version}</td>
                    <td className="py-1.5 text-xs text-muted-foreground">
                      {format(row.createdAt, "MMM d, HH:mm")}
                    </td>
                    <td className="py-1.5 text-xs text-muted-foreground">
                      {row.promotedAt ? format(row.promotedAt, "MMM d, HH:mm") : "—"}
                    </td>
                    <td className="py-1.5 text-xs text-muted-foreground">
                      {row.retiredAt ? format(row.retiredAt, "MMM d, HH:mm") : "—"}
                    </td>
                    <td className="py-1.5 tabular-nums text-right">
                      {row.evalScore !== null
                        ? `${(row.evalScore * 100).toFixed(1)}%`
                        : "—"}
                    </td>
                    <td className="py-1.5 text-xs text-muted-foreground max-w-md truncate">
                      {row.notes ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
