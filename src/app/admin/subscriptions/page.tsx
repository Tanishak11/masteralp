import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { format } from "date-fns";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CreditCard, CheckCircle2, Clock, XCircle, Shield, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";

export const metadata = { title: "Subscriptions" };

type PaymentStatus = "PAID" | "UNPAID" | "CANCELLED" | "EXEMPT";

const STATUS_STYLE: Record<PaymentStatus, string> = {
  PAID: "bg-emerald-500/10 text-emerald-700 border-emerald-500/30 dark:text-emerald-400",
  EXEMPT: "bg-muted text-muted-foreground border-border",
  UNPAID: "bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-400",
  CANCELLED: "bg-destructive/10 text-destructive border-destructive/30",
};

export default async function AdminSubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "UNIVERSITY_ADMIN") redirect("/");

  const { status } = await searchParams;
  const filter: PaymentStatus | null =
    status === "PAID" || status === "UNPAID" || status === "CANCELLED" || status === "EXEMPT"
      ? status
      : null;

  const users = await db.user.findMany({
    where: filter ? { paymentStatus: filter } : undefined,
    orderBy: [{ paymentStatus: "asc" }, { createdAt: "desc" }],
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      paymentStatus: true,
      subscriptionStartedAt: true,
      stripeCustomerId: true,
    },
    take: 500,
  });

  const allCounts = await db.user.groupBy({
    by: ["paymentStatus"],
    _count: { id: true },
  });
  const countOf = (s: PaymentStatus) =>
    allCounts.find((c) => c.paymentStatus === s)?._count.id ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Subscriptions"
        description="Per-user subscription status. Card data and invoice amounts are never shown — billing details live in Stripe."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Paid" value={countOf("PAID")} icon={CheckCircle2} />
        <StatCard label="Unpaid" value={countOf("UNPAID")} icon={Clock} />
        <StatCard label="Cancelled" value={countOf("CANCELLED")} icon={XCircle} />
        <StatCard label="Exempt" value={countOf("EXEMPT")} icon={Shield} />
      </div>

      <div className="flex flex-wrap gap-1.5 text-xs">
        <FilterChip label="All" href="/admin/subscriptions" active={!filter} />
        <FilterChip label="Paid" href="/admin/subscriptions?status=PAID" active={filter === "PAID"} />
        <FilterChip label="Unpaid" href="/admin/subscriptions?status=UNPAID" active={filter === "UNPAID"} />
        <FilterChip label="Cancelled" href="/admin/subscriptions?status=CANCELLED" active={filter === "CANCELLED"} />
        <FilterChip label="Exempt" href="/admin/subscriptions?status=EXEMPT" active={filter === "EXEMPT"} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">
            Users{filter ? ` — ${filter.toLowerCase()}` : ""} ({users.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {users.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No users match this filter.
            </p>
          ) : (
            <div className="divide-y divide-border">
              <div className="hidden grid-cols-[1fr_1fr_110px_110px_140px_90px] gap-3 px-1 pb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/70 md:grid">
                <span>Name</span>
                <span>Email</span>
                <span>Role</span>
                <span>Status</span>
                <span>Started</span>
                <span>Stripe</span>
              </div>
              {users.map((u) => (
                <div
                  key={u.id}
                  className="grid grid-cols-[1fr_auto] gap-2 py-2.5 text-sm md:grid-cols-[1fr_1fr_110px_110px_140px_90px]"
                >
                  <span className="truncate font-medium">{u.name}</span>
                  <span className="hidden truncate text-muted-foreground md:block">{u.email}</span>
                  <span className="hidden text-xs text-muted-foreground md:block">
                    {u.role.toLowerCase()}
                  </span>
                  <div>
                    <Badge
                      variant="outline"
                      className={cn("justify-center", STATUS_STYLE[u.paymentStatus as PaymentStatus])}
                    >
                      {u.paymentStatus}
                    </Badge>
                  </div>
                  <span className="hidden text-xs text-muted-foreground md:block">
                    {u.subscriptionStartedAt
                      ? format(u.subscriptionStartedAt, "MMM d, yyyy")
                      : "—"}
                  </span>
                  <div className="hidden md:block">
                    {u.stripeCustomerId ? (
                      <a
                        href={`https://dashboard.stripe.com/customers/${u.stripeCustomerId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                      >
                        View <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <p className="text-center text-[11px] text-muted-foreground">
        <CreditCard className="inline h-3 w-3 mr-1 align-text-bottom" />
        Financial detail (prices, invoices, card info) is available in the{" "}
        <a
          href="https://dashboard.stripe.com"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-foreground"
        >
          Stripe Dashboard
        </a>
        .
      </p>
    </div>
  );
}

function FilterChip({ label, href, active }: { label: string; href: string; active: boolean }) {
  return (
    <a
      href={href}
      className={cn(
        "rounded-full px-2.5 py-1 transition-colors",
        active
          ? "bg-primary/10 text-primary"
          : "border border-border text-muted-foreground hover:text-foreground hover:bg-accent",
      )}
    >
      {label}
    </a>
  );
}
