import { format } from "date-fns";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";
import { ModelVersionStatusPill } from "@/components/features/atlas-edu/ModelVersionStatusPill";

export const dynamic = "force-dynamic";

/**
 * Phase 20 — `AtlasEduModelVersion` browser.
 *
 * Read-only listing for /ops. Lifecycle actions (markReady / promote /
 * retire) flow through PATCH /api/admin/atlas-edu/model-versions/[id];
 * V1 doesn't surface them as buttons because they're high-stakes (a
 * promote silently retires the prior ACTIVE) — operators run them via
 * curl/Postman until 20b adds confirmation modals.
 */
export default async function OpsAtlasEduModelVersionsPage() {
  const versions = await db.atlasEduModelVersion.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Atlas-Edu-LM versions"
        description="Distilled-model lifecycle registry. Promote a READY version to flip it ACTIVE (auto-retires the prior)."
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Versions ({versions.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {versions.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No versions registered. POST /api/admin/atlas-edu/model-versions
              with {"{ name, baseModel, trainingDataset }"} to register one.
            </p>
          ) : (
            <div className="space-y-1">
              {versions.map((v) => {
                const dataset = v.trainingDataset as { totalExamples?: number } | null;
                return (
                  <div
                    key={v.id}
                    className="flex items-center gap-3 text-xs py-1.5 px-2 rounded hover:bg-muted/50"
                  >
                    <ModelVersionStatusPill status={v.status} />
                    <span className="font-mono font-medium w-48 truncate">
                      {v.name}
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {v.baseModel}
                    </Badge>
                    <span className="text-muted-foreground tabular-nums w-24">
                      {dataset?.totalExamples?.toLocaleString() ?? "—"} ex
                    </span>
                    <span className="text-muted-foreground tabular-nums w-32">
                      ${Number(v.costPer1kTokens).toFixed(6)}/1k
                    </span>
                    <span className="text-muted-foreground tabular-nums ml-auto">
                      {v.promotedAt
                        ? `promoted ${format(v.promotedAt, "MMM d")}`
                        : v.trainedAt
                          ? `ready ${format(v.trainedAt, "MMM d")}`
                          : `created ${format(v.createdAt, "MMM d")}`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
