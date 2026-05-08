import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export type ShadowEvalAggregate = {
  modelVersionName: string;
  fixturesRun: number;
  fixturesPassedCouncil: number;
  fixturesPassedDistilled: number;
  meanAgreement: number;
  totalCouncilCostUsd: number;
  totalDistilledCostUsd: number;
  meanCouncilLatencyMs: number;
  meanDistilledLatencyMs: number | null;
  errorCount: number;
};

function pct(n: number, d: number): string {
  if (d === 0) return "—";
  return `${((n / d) * 100).toFixed(0)}%`;
}

export function ShadowEvalSummaryCard({ summary }: { summary: ShadowEvalAggregate }) {
  const parity =
    summary.fixturesRun > 0
      ? summary.fixturesPassedDistilled / Math.max(1, summary.fixturesPassedCouncil)
      : 0;
  const costSavingsPct =
    summary.totalCouncilCostUsd > 0
      ? Math.max(
          0,
          (summary.totalCouncilCostUsd - summary.totalDistilledCostUsd) /
            summary.totalCouncilCostUsd,
        ) * 100
      : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">
          Shadow eval — <span className="text-muted-foreground">{summary.modelVersionName}</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <p className="text-muted-foreground">Fixtures</p>
            <p className="text-base font-semibold">{summary.fixturesRun}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Council pass</p>
            <p className="text-base font-semibold">
              {pct(summary.fixturesPassedCouncil, summary.fixturesRun)}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Distilled pass</p>
            <p className="text-base font-semibold">
              {pct(summary.fixturesPassedDistilled, summary.fixturesRun)}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Parity</p>
            <p className="text-base font-semibold">
              {summary.fixturesPassedCouncil === 0 ? "—" : `${(parity * 100).toFixed(0)}%`}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Mean agreement</p>
            <p className="text-base font-semibold">
              {(summary.meanAgreement * 100).toFixed(0)}%
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Cost savings</p>
            <p className="text-base font-semibold">{costSavingsPct.toFixed(0)}%</p>
          </div>
          <div>
            <p className="text-muted-foreground">Council p50 latency</p>
            <p className="text-base font-semibold">{summary.meanCouncilLatencyMs}ms</p>
          </div>
          <div>
            <p className="text-muted-foreground">Distilled p50 latency</p>
            <p className="text-base font-semibold">
              {summary.meanDistilledLatencyMs ?? "—"}
              {summary.meanDistilledLatencyMs ? "ms" : ""}
            </p>
          </div>
        </div>
        {summary.errorCount > 0 && (
          <p className="mt-3 text-xs text-amber-400">
            {summary.errorCount} distilled-side errors
          </p>
        )}
      </CardContent>
    </Card>
  );
}
