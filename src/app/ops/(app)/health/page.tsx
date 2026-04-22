import { headers } from "next/headers";
import { format } from "date-fns";
import { HeartPulse, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";
import { getHealthSnapshot } from "@/lib/services/ops-metrics";

// Force fresh fetch on every view — health is time-sensitive.
export const dynamic = "force-dynamic";

async function resolveBaseUrl(): Promise<string> {
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? "http";
  const host = h.get("host") ?? "localhost:3000";
  return `${proto}://${host}`;
}

function statusBadge(ok: unknown, label: string) {
  const isOk = ok === true || ok === "ok" || ok === "configured";
  return (
    <Badge variant={isOk ? "default" : "destructive"} className="text-xs">
      {label}
    </Badge>
  );
}

export default async function OpsHealthPage() {
  const baseUrl = await resolveBaseUrl();
  const health = await getHealthSnapshot(baseUrl);

  const [applied, pending] = await Promise.all([
    db.$queryRawUnsafe<Array<{ count: bigint }>>(
      `SELECT COUNT(*)::bigint AS count FROM "_prisma_migrations" WHERE finished_at IS NOT NULL`
    ).catch(() => [{ count: BigInt(0) }]),
    db.$queryRawUnsafe<Array<{ count: bigint }>>(
      `SELECT COUNT(*)::bigint AS count FROM "_prisma_migrations" WHERE finished_at IS NULL`
    ).catch(() => [{ count: BigInt(0) }]),
  ]);

  const raw = (health.raw ?? {}) as Record<string, unknown>;
  const statusLabel = String(raw.status ?? health.status).toUpperCase();
  const uptimeSeconds = typeof raw.uptime === "number" ? raw.uptime : null;

  return (
    <>
      <PageHeader
        title="Platform Health"
        description={`Live snapshot from /api/health · checked at ${format(health.fetchedAt, "HH:mm:ss")}`}
      >
        <form action="/ops/health">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs hover:bg-muted/40"
          >
            <RefreshCw className="h-3 w-3" />
            Refresh
          </button>
        </form>
      </PageHeader>

      <Card className="mb-4">
        <CardContent className="flex items-center gap-3 py-4">
          <HeartPulse
            className={`h-5 w-5 ${
              health.status === "ok"
                ? "text-success"
                : health.status === "degraded"
                ? "text-warning"
                : "text-destructive"
            }`}
          />
          <div className="flex-1">
            <p className="text-sm font-semibold">{statusLabel}</p>
            {uptimeSeconds != null && (
              <p className="text-xs text-muted-foreground">
                Uptime {Math.floor(uptimeSeconds / 60)}m {Math.floor(uptimeSeconds % 60)}s
              </p>
            )}
            {health.error && (
              <p className="text-xs text-destructive">{health.error}</p>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        <Card>
          <CardHeader>
            <CardTitle className="font-medium">Subsystems</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Database</dt>
              <dd className="text-right">
                {statusBadge((raw.db as Record<string, unknown> | undefined)?.status, String((raw.db as Record<string, unknown> | undefined)?.status ?? "unknown"))}
              </dd>
              <dt className="text-muted-foreground">Redis</dt>
              <dd className="text-right">
                {statusBadge((raw.redis as Record<string, unknown> | undefined)?.status, String((raw.redis as Record<string, unknown> | undefined)?.status ?? "—"))}
              </dd>
              <dt className="text-muted-foreground">Storage</dt>
              <dd className="text-right">
                {statusBadge((raw.storage as Record<string, unknown> | undefined)?.status, String((raw.storage as Record<string, unknown> | undefined)?.status ?? "—"))}
              </dd>
              <dt className="text-muted-foreground">AI (configured)</dt>
              <dd className="text-right text-xs text-muted-foreground">
                {(() => {
                  const ai = raw.ai as Record<string, unknown> | undefined;
                  if (!ai) return "—";
                  const keys = Object.keys(ai).filter((k) => (ai as Record<string, unknown>)[k] === true || (ai as Record<string, unknown>)[k] === "configured");
                  return keys.length > 0 ? keys.join(", ") : "none";
                })()}
              </dd>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-medium">Migrations</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Applied</dt>
              <dd className="text-right tabular-nums">
                {Number(applied[0]?.count ?? 0)}
              </dd>
              <dt className="text-muted-foreground">Pending</dt>
              <dd className="text-right tabular-nums">
                {Number(pending[0]?.count ?? 0) === 0 ? (
                  <Badge variant="default" className="text-xs">none</Badge>
                ) : (
                  <Badge variant="destructive" className="text-xs">
                    {Number(pending[0]?.count ?? 0)}
                  </Badge>
                )}
              </dd>
            </dl>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">Raw /api/health</CardTitle>
        </CardHeader>
        <CardContent>
          <pre className="text-xs text-muted-foreground bg-muted/30 rounded p-3 overflow-x-auto">
            {JSON.stringify(health.raw, null, 2)}
          </pre>
        </CardContent>
      </Card>
    </>
  );
}
