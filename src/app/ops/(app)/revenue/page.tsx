import Link from "next/link";
import { format } from "date-fns";
import { DollarSign, TrendingUp, ExternalLink, Users } from "lucide-react";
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
  getRevenueSnapshot,
  getUniversitiesSnapshot,
} from "@/lib/services/ops-metrics";

function formatMoney(n: number): string {
  return `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

const STRIPE_DASHBOARD_BASE = "https://dashboard.stripe.com";

export default async function OpsRevenuePage() {
  const [snap, unis, recentSubs] = await Promise.all([
    getRevenueSnapshot(),
    getUniversitiesSnapshot(),
    db.user.findMany({
      where: { stripeSubscriptionId: { not: null }, deletedAt: null },
      select: {
        id: true,
        name: true,
        email: true,
        paymentStatus: true,
        stripeCustomerId: true,
        subscriptionStartedAt: true,
        university: { select: { name: true } },
      },
      orderBy: { subscriptionStartedAt: "desc" },
      take: 15,
    }),
  ]);

  const paid = snap.statusCounts.PAID ?? 0;
  const unpaid = snap.statusCounts.UNPAID ?? 0;
  const cancelled = snap.statusCounts.CANCELLED ?? 0;
  const exempt = snap.statusCounts.EXEMPT ?? 0;

  return (
    <>
      <PageHeader
        title="Revenue"
        description={`Estimated at $${snap.seatPriceUsd}/seat/month. Actuals live in Stripe.`}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 mb-6">
        <StatCard
          label="Est. MRR"
          value={formatMoney(snap.estimatedMonthlyUsd)}
          icon={DollarSign}
        />
        <StatCard
          label="Est. ARR"
          value={formatMoney(snap.estimatedAnnualUsd)}
          icon={TrendingUp}
        />
        <StatCard label="Paying seats" value={paid} icon={Users} />
        <StatCard
          label="Unpaid / trial"
          value={unpaid}
          icon={Users}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        <Card>
          <CardHeader>
            <CardTitle className="font-medium">Status mix</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Paid</dt>
              <dd className="tabular-nums text-right text-success">{paid}</dd>
              <dt className="text-muted-foreground">Unpaid</dt>
              <dd className="tabular-nums text-right">{unpaid}</dd>
              <dt className="text-muted-foreground">Cancelled</dt>
              <dd className="tabular-nums text-right text-destructive">
                {cancelled}
              </dd>
              <dt className="text-muted-foreground">Exempt</dt>
              <dd className="tabular-nums text-right">{exempt}</dd>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-medium">Per-university revenue</CardTitle>
          </CardHeader>
          <CardContent>
            {unis.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">
                No universities.
              </p>
            ) : (
              <ul className="divide-y">
                {unis.map((u) => (
                  <li
                    key={u.id}
                    className="flex items-center gap-3 py-2"
                  >
                    <Link
                      href={`/ops/universities/${u.id}`}
                      className="flex-1 min-w-0 hover:text-primary"
                    >
                      <p className="text-sm font-medium truncate">{u.name}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {u.paying} paying · {u.unpaid} unpaid
                      </p>
                    </Link>
                    <span className="text-sm font-semibold tabular-nums shrink-0">
                      {formatMoney(u.estimatedMonthlyUsd)}/mo
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">Recent subscriptions</CardTitle>
        </CardHeader>
        <CardContent>
          {recentSubs.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">
              No Stripe subscriptions yet.
            </p>
          ) : (
            <ul className="divide-y">
              {recentSubs.map((u) => (
                <li key={u.id} className="flex items-center gap-3 py-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{u.name}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {u.email} · {u.university?.name ?? "no tenant"}
                    </p>
                  </div>
                  <Badge
                    variant={u.paymentStatus === "PAID" ? "default" : "outline"}
                    className="text-xs shrink-0"
                  >
                    {u.paymentStatus}
                  </Badge>
                  <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                    {u.subscriptionStartedAt
                      ? format(u.subscriptionStartedAt, "MMM d, yyyy")
                      : "—"}
                  </span>
                  {u.stripeCustomerId && (
                    <a
                      href={`${STRIPE_DASHBOARD_BASE}/customers/${u.stripeCustomerId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 shrink-0"
                    >
                      Stripe <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
