import { format, subDays } from "date-fns";
import { Cpu, DollarSign, Zap } from "lucide-react";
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

function formatUsd(n: number): string {
  if (n >= 100) return `$${n.toFixed(2)}`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  if (n >= 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(6)}`;
}

function n(x: unknown): number {
  if (typeof x === "number") return x;
  if (typeof x === "bigint") return Number(x);
  if (x && typeof x === "object" && "toNumber" in x) {
    return (x as { toNumber: () => number }).toNumber();
  }
  return Number(x) || 0;
}

export default async function OpsAiSpendPage() {
  const since30 = subDays(new Date(), 30);
  const since7 = subDays(new Date(), 7);
  const since1 = subDays(new Date(), 1);

  const [totals30, totals7, totals1, byFeature, byModel, byUser, recent] =
    await Promise.all([
      db.aIUsageEvent.aggregate({
        where: { createdAt: { gte: since30 } },
        _sum: { totalTokens: true, estimatedCost: true },
        _count: { id: true },
      }),
      db.aIUsageEvent.aggregate({
        where: { createdAt: { gte: since7 } },
        _sum: { totalTokens: true, estimatedCost: true },
        _count: { id: true },
      }),
      db.aIUsageEvent.aggregate({
        where: { createdAt: { gte: since1 } },
        _sum: { totalTokens: true, estimatedCost: true },
        _count: { id: true },
      }),
      db.aIUsageEvent.groupBy({
        by: ["feature"],
        where: { createdAt: { gte: since30 } },
        _sum: { totalTokens: true, estimatedCost: true },
        _count: { id: true },
      }),
      db.aIUsageEvent.groupBy({
        by: ["provider", "model"],
        where: { createdAt: { gte: since30 } },
        _sum: { totalTokens: true, estimatedCost: true },
        _count: { id: true },
      }),
      db.aIUsageEvent.groupBy({
        by: ["userId"],
        where: { createdAt: { gte: since30 }, userId: { not: null } },
        _sum: { totalTokens: true, estimatedCost: true },
        _count: { id: true },
        orderBy: { _sum: { estimatedCost: "desc" } },
        take: 10,
      }),
      db.aIUsageEvent.findMany({
        where: { createdAt: { gte: since7 } },
        orderBy: { createdAt: "desc" },
        take: 20,
        include: {
          user: { select: { email: true, name: true } },
          course: { select: { code: true, title: true } },
        },
      }),
    ]);

  // Backfill actor emails for "by user" top-spender list (groupBy doesn't join).
  const topUserIds = byUser.map((r) => r.userId).filter((x): x is string => !!x);
  const topUsers = await db.user.findMany({
    where: { id: { in: topUserIds } },
    select: { id: true, name: true, email: true, role: true },
  });
  const userMap = new Map(topUsers.map((u) => [u.id, u]));

  return (
    <>
      <PageHeader
        title="AI Spend"
        description="Token consumption + estimated cost across all providers. Estimated from in-repo pricing table."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 mb-6">
        <StatCard
          label="Spend · 30d"
          value={formatUsd(n(totals30._sum.estimatedCost))}
          icon={DollarSign}
          trend={{ value: `${(totals30._count.id).toLocaleString()} calls`, positive: true }}
        />
        <StatCard
          label="Spend · 7d"
          value={formatUsd(n(totals7._sum.estimatedCost))}
          icon={DollarSign}
          trend={{ value: `${(totals7._count.id).toLocaleString()} calls`, positive: true }}
        />
        <StatCard
          label="Spend · 1d"
          value={formatUsd(n(totals1._sum.estimatedCost))}
          icon={Zap}
          trend={{ value: `${(totals1._count.id).toLocaleString()} calls`, positive: true }}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        <Card>
          <CardHeader>
            <CardTitle className="font-medium">By feature (30d)</CardTitle>
          </CardHeader>
          <CardContent>
            {byFeature.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">
                No AI calls logged yet.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-muted-foreground text-left">
                    <th className="pb-1">Feature</th>
                    <th className="pb-1 tabular-nums text-right">Calls</th>
                    <th className="pb-1 tabular-nums text-right">Tokens</th>
                    <th className="pb-1 tabular-nums text-right">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {byFeature
                    .sort((a, b) => n(b._sum.estimatedCost) - n(a._sum.estimatedCost))
                    .map((f) => (
                      <tr key={f.feature}>
                        <td className="py-1.5 font-mono text-xs">{f.feature}</td>
                        <td className="py-1.5 tabular-nums text-right">
                          {f._count.id}
                        </td>
                        <td className="py-1.5 tabular-nums text-right">
                          {(n(f._sum.totalTokens)).toLocaleString()}
                        </td>
                        <td className="py-1.5 tabular-nums text-right font-medium">
                          {formatUsd(n(f._sum.estimatedCost))}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-medium">By model (30d)</CardTitle>
          </CardHeader>
          <CardContent>
            {byModel.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">—</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-muted-foreground text-left">
                    <th className="pb-1">Provider / model</th>
                    <th className="pb-1 tabular-nums text-right">Calls</th>
                    <th className="pb-1 tabular-nums text-right">Tokens</th>
                    <th className="pb-1 tabular-nums text-right">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {byModel
                    .sort((a, b) => n(b._sum.estimatedCost) - n(a._sum.estimatedCost))
                    .map((m) => (
                      <tr key={`${m.provider}:${m.model}`}>
                        <td className="py-1.5 font-mono text-xs truncate">
                          {m.provider}/{m.model}
                        </td>
                        <td className="py-1.5 tabular-nums text-right">
                          {m._count.id}
                        </td>
                        <td className="py-1.5 tabular-nums text-right">
                          {(n(m._sum.totalTokens)).toLocaleString()}
                        </td>
                        <td className="py-1.5 tabular-nums text-right font-medium">
                          {formatUsd(n(m._sum.estimatedCost))}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="font-medium flex items-center gap-2">
            <Cpu className="h-4 w-4" />
            Top spenders · 30d
          </CardTitle>
        </CardHeader>
        <CardContent>
          {byUser.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">
              No attributed AI activity yet.
            </p>
          ) : (
            <ul className="divide-y">
              {byUser.map((u) => {
                const actor = u.userId ? userMap.get(u.userId) : null;
                return (
                  <li
                    key={u.userId ?? "anon"}
                    className="flex items-center gap-3 py-2"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">
                        {actor?.name ?? "(unknown user)"}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        {actor?.email ?? u.userId ?? "—"}
                      </p>
                    </div>
                    {actor?.role && (
                      <Badge variant="outline" className="text-xs shrink-0">
                        {actor.role}
                      </Badge>
                    )}
                    <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                      {u._count.id} calls
                    </span>
                    <span className="text-sm font-semibold tabular-nums shrink-0">
                      {formatUsd(n(u._sum.estimatedCost))}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">Recent calls</CardTitle>
        </CardHeader>
        <CardContent>
          {recent.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">
              No AI events captured yet. Call <code className="text-xs bg-muted px-1 py-0.5 rounded">generateText</code> with <code className="text-xs bg-muted px-1 py-0.5 rounded">usageContext</code> to populate.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground text-left">
                  <th className="pb-1">When</th>
                  <th className="pb-1">Feature</th>
                  <th className="pb-1">Model</th>
                  <th className="pb-1">User</th>
                  <th className="pb-1">Course</th>
                  <th className="pb-1 tabular-nums text-right">Tokens</th>
                  <th className="pb-1 tabular-nums text-right">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {recent.map((r) => (
                  <tr key={r.id}>
                    <td className="py-1.5 text-xs text-muted-foreground tabular-nums">
                      {format(r.createdAt, "MMM d HH:mm")}
                    </td>
                    <td className="py-1.5 font-mono text-xs">{r.feature}</td>
                    <td className="py-1.5 font-mono text-xs">{r.model}</td>
                    <td className="py-1.5 text-xs truncate max-w-[140px]">
                      {r.user?.email ?? "—"}
                    </td>
                    <td className="py-1.5 text-xs truncate max-w-[120px]">
                      {r.course?.code ?? "—"}
                    </td>
                    <td className="py-1.5 tabular-nums text-right">
                      {r.totalTokens}
                    </td>
                    <td className="py-1.5 tabular-nums text-right font-medium">
                      {formatUsd(n(r.estimatedCost))}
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
