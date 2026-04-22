import Link from "next/link";
import { headers } from "next/headers";
import { format } from "date-fns";
import {
  Users,
  Building2,
  DollarSign,
  Activity,
  HeartPulse,
  ArrowRight,
  Target,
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
import {
  getPlatformCounts,
  getActivityWindow,
  getUniversitiesSnapshot,
  getRevenueSnapshot,
  getHealthSnapshot,
} from "@/lib/services/ops-metrics";

function formatMoney(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}k`;
  return `$${n.toFixed(0)}`;
}

async function resolveBaseUrl(): Promise<string> {
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? "http";
  const host = h.get("host") ?? "localhost:3000";
  return `${proto}://${host}`;
}

export default async function OpsOverviewPage() {
  const baseUrl = await resolveBaseUrl();

  const [counts, week, day, unis, revenue, health, recentEvents] =
    await Promise.all([
      getPlatformCounts(),
      getActivityWindow(7),
      getActivityWindow(1),
      getUniversitiesSnapshot(),
      getRevenueSnapshot(),
      getHealthSnapshot(baseUrl),
      db.learningEvent.findMany({
        where: {
          type: {
            in: [
              "PROFESSOR_APPROVED",
              "PROFESSOR_REJECTED",
              "USER_ARCHIVED",
              "USER_RESTORED",
              "USER_DELETED",
              "USER_STAFF_GRANTED",
              "USER_STAFF_REVOKED",
            ],
          },
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
    ]);

  const healthColor: Record<typeof health.status, string> = {
    ok: "text-success bg-success/10 border-success/20",
    degraded: "text-warning bg-warning/10 border-warning/20",
    down: "text-destructive bg-destructive/10 border-destructive/20",
    unknown: "text-muted-foreground bg-muted",
  };

  return (
    <>
      <PageHeader
        title="MasterAlp Overview"
        description="Cross-tenant snapshot — everything the team needs in one place."
      >
        <Link
          href="/ops/health"
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${healthColor[health.status]}`}
        >
          <HeartPulse className="h-3 w-3" />
          {health.status.toUpperCase()}
        </Link>
      </PageHeader>

      {/* Top-row platform stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 mb-6">
        <StatCard
          label="Total users"
          value={counts.users}
          icon={Users}
          href="/ops/users"
          trend={{ value: `+${week.newUsers} in 7d`, positive: week.newUsers > 0 }}
        />
        <StatCard
          label="Universities"
          value={counts.universities}
          icon={Building2}
          href="/ops/universities"
        />
        <StatCard
          label="Est. MRR"
          value={formatMoney(revenue.estimatedMonthlyUsd)}
          icon={DollarSign}
          href="/ops/revenue"
          trend={{ value: `${revenue.statusCounts.PAID ?? 0} paying`, positive: (revenue.statusCounts.PAID ?? 0) > 0 }}
        />
        <StatCard
          label="Active 7d"
          value={week.activeUsers}
          icon={Activity}
          href="/ops/usage"
          trend={{ value: `${day.activeUsers} today`, positive: day.activeUsers > 0 }}
        />
        <StatCard
          label="Pilots"
          value="1" // placeholder; updated in Wave 2 via Course.pilotLabel
          icon={Target}
          href="/ops/pilots"
        />
      </div>

      {/* Universities cards (≤5 expected near-term) */}
      <Card className="mb-6">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="font-medium">Universities</CardTitle>
          <Link
            href="/ops/universities"
            className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
          >
            All universities
            <ArrowRight className="h-3 w-3" />
          </Link>
        </CardHeader>
        <CardContent>
          {unis.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">No universities yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {unis.map((u) => (
                <Link
                  key={u.id}
                  href={`/ops/universities/${u.id}`}
                  className="block rounded-lg border p-4 hover:bg-muted/20 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{u.name}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {u.slug}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-xs shrink-0">
                      {u.userCount} users
                    </Badge>
                  </div>
                  <dl className="grid grid-cols-2 gap-1 text-xs text-muted-foreground">
                    <dt>Professors</dt>
                    <dd className="text-foreground tabular-nums text-right">
                      {u.professorCount}
                    </dd>
                    <dt>Students</dt>
                    <dd className="text-foreground tabular-nums text-right">
                      {u.studentCount}
                    </dd>
                    <dt>Courses</dt>
                    <dd className="text-foreground tabular-nums text-right">
                      {u.courseCount}
                    </dd>
                    <dt>Active (7d)</dt>
                    <dd className="text-foreground tabular-nums text-right">
                      {u.activeLast7d}
                    </dd>
                    <dt>Paying</dt>
                    <dd className="text-foreground tabular-nums text-right">
                      {u.paying}
                    </dd>
                    <dt>Est. monthly</dt>
                    <dd className="text-foreground tabular-nums text-right">
                      {formatMoney(u.estimatedMonthlyUsd)}
                    </dd>
                  </dl>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Recent admin activity (cross-tenant) */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="font-medium">Recent admin activity</CardTitle>
          <Link
            href="/ops/audit"
            className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
          >
            Full audit log
            <ArrowRight className="h-3 w-3" />
          </Link>
        </CardHeader>
        <CardContent>
          {recentEvents.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">
              No admin events yet.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {recentEvents.map((ev) => (
                <li
                  key={ev.id}
                  className="flex items-center gap-3 py-1.5 border-b last:border-0"
                >
                  <Badge variant="outline" className="text-xs font-mono shrink-0">
                    {ev.type}
                  </Badge>
                  <span className="text-xs text-muted-foreground flex-1 truncate">
                    actor={ev.userId.slice(0, 8)}…
                    {ev.payload && typeof ev.payload === "object" && "targetEmail" in ev.payload
                      ? ` · target=${(ev.payload as { targetEmail: string }).targetEmail}`
                      : ""}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                    {format(ev.createdAt, "MMM d · HH:mm")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
