import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireApproved } from "@/lib/auth-approved";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SubscribeButton, ManageSubscriptionButton } from "./subscribe-button";
import { Check } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignOutLink } from "@/components/auth/sign-out-link";
import { planForRole } from "@/lib/plans";

export const metadata = { title: "Subscribe — MasterAlp" };

export default async function BillingPage() {
  // Don't let pending professors see a payment form before they've been
  // approved — requireApproved() redirects them to /pending-approval.
  await requireApproved();

  const session = await auth();
  if (!session?.user) redirect("/login");

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      name: true,
      email: true,
      role: true,
      paymentStatus: true,
      subscriptionStartedAt: true,
      stripeCustomerId: true,
    },
  });
  if (!user) redirect("/login");

  // Already paid / exempt → kick back to the role-aware redirector.
  if (user.paymentStatus === "PAID" || user.paymentStatus === "EXEMPT") {
    if (user.role === "UNIVERSITY_ADMIN") redirect("/admin/overview");
    if (user.role === "MASTERALP_STAFF") redirect("/ops");
    redirect("/dashboard");
  }

  const roleLabel =
    user.role === "PROFESSOR"
      ? "Professor"
      : user.role === "STUDENT"
        ? "Student"
        : user.role.toLowerCase();

  const isCancelled = user.paymentStatus === "CANCELLED";
  const plan = planForRole(user.role);

  return (
    <AuthShell
      step={3}
      heroTitle="One subscription,"
      heroSubtitle="full access."
      heroDescription="Unlock every assessment, study plan, and grading tool MasterAlp has for your role. Cancel any time from the Stripe portal."
      formMaxWidth="md"
      footer={<SignOutLink label="Not now — sign out" />}
    >
      <Card className="border-0 shadow-none">
        <CardHeader className="px-0 pb-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle className="text-2xl font-semibold tracking-tight">
                {isCancelled ? "Reactivate your subscription" : "Subscribe to continue"}
              </CardTitle>
              <CardDescription className="mt-1">
                {isCancelled
                  ? "Your subscription ended — re-subscribe to regain access."
                  : "A monthly subscription unlocks MasterAlp for your role."}
              </CardDescription>
            </div>
            <Badge variant="outline" className="shrink-0">
              {roleLabel}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="px-0 space-y-5">
          {/* Price block */}
          <div className="rounded-2xl border border-primary/30 bg-primary/[0.03] p-5 space-y-4">
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-4xl font-bold tracking-tight tabular-nums">
                  {plan.price}
                </span>
                <span className="text-sm text-muted-foreground">/ month</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {plan.priceSuffix} · cancel anytime
              </p>
            </div>

            <ul className="space-y-2.5">
              {plan.billingHighlights.map((feature) => (
                <li key={feature} className="flex items-start gap-2.5 text-sm">
                  <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  <span className="leading-snug">{feature}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Who you're signed in as */}
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <div className="min-w-0 truncate">
              <span className="text-foreground font-medium">{user.name}</span>
              <span className="mx-1">·</span>
              <span className="truncate">{user.email}</span>
            </div>
            <span
              className={
                isCancelled
                  ? "text-destructive font-medium"
                  : "text-amber-600 dark:text-amber-400 font-medium"
              }
            >
              {user.paymentStatus}
            </span>
          </div>

          {/* CTAs */}
          <div className="flex flex-col gap-2">
            <SubscribeButton label={isCancelled ? "Reactivate subscription" : "Subscribe"} />
            {user.stripeCustomerId && isCancelled ? <ManageSubscriptionButton /> : null}
          </div>

          <p className="text-[11px] text-muted-foreground leading-relaxed">
            Payment is handled by <strong className="text-foreground/80">Stripe</strong> —
            MasterAlp never sees your card details. Have a promo code? You&apos;ll
            enter it on the next screen.
          </p>

          <p className="text-[11px] text-center text-muted-foreground pt-1">
            Need help? Email{" "}
            <a
              href="mailto:support@masteralp.com"
              className="underline hover:text-foreground"
            >
              support@masteralp.com
            </a>
          </p>
        </CardContent>
      </Card>
    </AuthShell>
  );
}
