import { format } from "date-fns";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";
import { ShadowEvalSummaryCard } from "@/components/features/atlas-edu/ShadowEvalSummary";

export const dynamic = "force-dynamic";

/**
 * Phase 20 — shadow eval browser.
 *
 * Aggregates the most-recent batch by `modelVersionId` and shows an
 * aggregate summary card per version, then a detail table of the latest
 * 100 individual fixture rows. Once 20b lands the weekly cron, this
 * page becomes the at-a-glance "is the distilled model ready to go
 * live?" surface.
 */
export default async function OpsAtlasEduShadowEvalsPage() {
  const recent = await db.atlasEduShadowEvalRun.findMany({
    orderBy: { ranAt: "desc" },
    take: 100,
    include: { modelVersion: { select: { name: true, status: true } } },
  });

  // Aggregate the most recent ~50 rows per version into a summary.
  const byVersion = new Map<string, typeof recent>();
  for (const row of recent) {
    const arr = byVersion.get(row.modelVersionId) ?? [];
    arr.push(row);
    byVersion.set(row.modelVersionId, arr);
  }

  const summaries = [...byVersion.entries()].map(([, rows]) => {
    const fixturesRun = rows.length;
    const fixturesPassedCouncil = rows.filter((r) => Number(r.councilScore ?? 0) >= 1).length;
    const fixturesPassedDistilled = rows.filter(
      (r) => r.distilledScore !== null && Number(r.distilledScore) >= 1,
    ).length;
    const meanAgreement =
      rows.reduce((s, r) => s + (r.agreementJaccard ?? 0), 0) /
      Math.max(1, rows.filter((r) => r.agreementJaccard !== null).length);
    const totalCouncilCostUsd = rows.reduce(
      (s, r) => s + Number(r.councilCostUsd ?? 0),
      0,
    );
    const totalDistilledCostUsd = rows.reduce(
      (s, r) => s + Number(r.distilledCostUsd ?? 0),
      0,
    );
    const meanCouncilLatencyMs = Math.round(
      rows.reduce((s, r) => s + r.councilLatencyMs, 0) / Math.max(1, fixturesRun),
    );
    const distilledLatencies = rows
      .map((r) => r.distilledLatencyMs)
      .filter((n): n is number => n !== null);
    const meanDistilledLatencyMs =
      distilledLatencies.length > 0
        ? Math.round(
            distilledLatencies.reduce((s, n) => s + n, 0) / distilledLatencies.length,
          )
        : null;
    const errorCount = rows.filter((r) => !!r.errorMessage).length;

    return {
      modelVersionName: rows[0]!.modelVersion.name,
      fixturesRun,
      fixturesPassedCouncil,
      fixturesPassedDistilled,
      meanAgreement,
      totalCouncilCostUsd,
      totalDistilledCostUsd,
      meanCouncilLatencyMs,
      meanDistilledLatencyMs,
      errorCount,
    };
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Atlas-Edu-LM shadow evals"
        description="Side-by-side council vs distilled scoring per fixture. Aggregate cards summarize the most recent 100 rows."
      />

      {summaries.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">
              No shadow-eval rows yet. POST /api/admin/atlas-edu/shadow-eval
              with {"{ modelVersionId }"} to kick a run.
            </p>
          </CardContent>
        </Card>
      ) : (
        summaries.map((s) => <ShadowEvalSummaryCard key={s.modelVersionName} summary={s} />)
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Fixture rows ({recent.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {recent.length === 0 ? (
            <p className="text-xs text-muted-foreground">No rows.</p>
          ) : (
            recent.map((r) => (
              <div
                key={r.id}
                className="flex items-center gap-3 text-xs py-1.5 px-2 rounded hover:bg-muted/50"
              >
                <span className="text-muted-foreground tabular-nums w-28 shrink-0">
                  {format(r.ranAt, "MMM d HH:mm")}
                </span>
                <Badge variant="outline" className="text-[10px] font-mono">
                  {r.modelVersion.name}
                </Badge>
                <Badge variant="outline" className="text-[10px] font-mono">
                  {r.agentId}
                </Badge>
                <span className="text-muted-foreground truncate w-32">
                  {r.fixtureName}
                </span>
                <span className="tabular-nums w-20 text-right">
                  C {Number(r.councilScore ?? 0).toFixed(0)}
                </span>
                <span className="tabular-nums w-20 text-right">
                  D {r.distilledScore === null ? "—" : Number(r.distilledScore).toFixed(0)}
                </span>
                <span className="tabular-nums w-20 text-right text-muted-foreground">
                  J {r.agreementJaccard === null ? "—" : (Number(r.agreementJaccard) * 100).toFixed(0) + "%"}
                </span>
                <span className="tabular-nums ml-auto w-24 text-right text-muted-foreground">
                  {r.councilLatencyMs}/{r.distilledLatencyMs ?? "err"}ms
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
