import { format } from "date-fns";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Phase 20 — paginated trace browser.
 *
 * V1 ships a flat reverse-chronological table; agent-filter and full
 * trace-detail expansion are wired through props but the surface is
 * intentionally minimal. Use the /api/ops/atlas-edu/traces/[id]
 * endpoint or psql for full payload inspection until the drawer ships.
 */
export default async function OpsAtlasEduTracesPage({
  searchParams,
}: {
  searchParams: Promise<{ agentId?: string }>;
}) {
  const sp = await searchParams;
  const agentId = sp.agentId ?? null;

  const traces = await db.agentTrainingTrace.findMany({
    where: agentId ? { agentId } : undefined,
    orderBy: { capturedAt: "desc" },
    take: 100,
    select: {
      id: true,
      agentId: true,
      promptVersion: true,
      modelUsed: true,
      inputTokens: true,
      outputTokens: true,
      verifierScore: true,
      tags: true,
      capturedAt: true,
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Atlas-Edu-LM traces"
        description={
          agentId
            ? `Captured council traces · agent: ${agentId}`
            : "Captured council traces (most recent 100)."
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Traces ({traces.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {traces.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No matching traces. (Capture is off by default — set
              ATLAS_EDU_TRACE_CAPTURE=1 and run a council fixture eval to see
              rows here.)
            </p>
          ) : (
            traces.map((t) => (
              <div
                key={t.id}
                className="flex items-center gap-3 text-xs py-1.5 px-2 rounded hover:bg-muted/50"
              >
                <span
                  className="text-muted-foreground tabular-nums w-32 shrink-0"
                  title={format(t.capturedAt, "PPpp")}
                >
                  {format(t.capturedAt, "MMM d HH:mm:ss")}
                </span>
                <Badge variant="outline" className="text-[10px] font-mono">
                  {t.agentId}
                </Badge>
                <Badge variant="outline" className="text-[10px] font-mono">
                  {t.modelUsed}
                </Badge>
                <span className="text-muted-foreground truncate w-32">
                  {t.promptVersion}
                </span>
                <span className="text-muted-foreground tabular-nums w-24 text-right">
                  {t.inputTokens}/{t.outputTokens} tok
                </span>
                <span className="text-muted-foreground tabular-nums w-16 text-right">
                  {t.verifierScore !== null
                    ? `v=${t.verifierScore.toFixed(2)}`
                    : "—"}
                </span>
                <span className="text-muted-foreground font-mono truncate flex-1 min-w-0">
                  {t.id}
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
