import Link from "next/link";
import { redirect } from "next/navigation";
import type Stripe from "stripe";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { stripe } from "@/lib/stripe";
import { logger } from "@/lib/logger";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Check, Sparkles, ArrowRight } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { planForRole } from "@/lib/plans";

export const metadata = { title: "Welcome" };

export default async function BillingSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { session_id } = await searchParams;

  // Optimistically flip the user's status before the webhook arrives.
  // The webhook is authoritative; this just prevents a confusing loop
  // in dev when `stripe listen` isn't running.
  if (session_id) {
    try {
      const checkoutSession =
        await stripe.checkout.sessions.retrieve(session_id);
      if (checkoutSession.payment_status === "paid") {
        await db.user.update({
          where: { id: session.user.id },
          data: {
            paymentStatus: "PAID",
            stripeSubscriptionId:
              typeof checkoutSession.subscription === "string"
                ? checkoutSession.subscription
                : (checkoutSession.subscription as Stripe.Subscription | null)
                    ?.id,
            subscriptionStartedAt: new Date(),
          },
        });
      }
    } catch (err) {
      logger.warn("Billing success: could not retrieve Stripe session", {
        sessionId: session_id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Pull fresh user for name, email, role for display.
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { name: true, email: true, role: true },
  });
  const plan = user ? planForRole(user.role) : null;

  const renewalDate = new Date();
  renewalDate.setMonth(renewalDate.getMonth() + 1);
  const renewalLabel = renewalDate.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <AuthShell
      step={3}
      stepsComplete
      heroTitle="You're all set."
      heroSubtitle="Welcome to MasterAlp."
      heroDescription="Your subscription is active. Head to your dashboard to start building, studying, or grading."
      formMaxWidth="md"
      showTrustStrip={false}
    >
      <Card className="border-0 shadow-none bg-transparent relative overflow-hidden">
        <div className="confetti-burst" aria-hidden />
        <CardHeader className="px-0 pb-5 text-center relative">
          <div className="flex justify-center mb-4">
            <div className="relative h-20 w-20 rounded-full bg-gradient-to-br from-green-400 to-emerald-600 flex items-center justify-center shadow-xl shadow-green-500/30 animate-in-scale">
              <Check className="h-10 w-10 text-white" strokeWidth={3} />
              <div className="absolute inset-0 rounded-full ring-4 ring-green-500/20 animate-pulse-subtle" />
            </div>
          </div>
          <CardTitle className="text-3xl font-bold tracking-tight">
            Payment Successful!
          </CardTitle>
          <CardDescription className="text-base mt-2">
            Welcome to MasterAlp {plan?.name ?? ""} 🎉
            <span className="block text-xs mt-1 text-muted-foreground">
              Your subscription is now active.
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0 space-y-5 relative">
          {/* Subscription details card */}
          <div className="rounded-2xl border border-border/60 bg-card p-5 space-y-3">
            <p className="text-sm font-semibold">Subscription Details</p>
            <dl className="space-y-2 text-sm">
              <Row
                label="Plan"
                value={
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    {plan?.name ?? "MasterAlp"} Plan
                  </span>
                }
              />
              <Row
                label="Amount"
                value={`${plan?.price ?? "$20"} / month`}
              />
              <Row label="Payment Method" value="Credit card (via Stripe)" />
              <Row
                label="Next Billing Date"
                value={renewalLabel}
              />
              <Row
                label="Receipt"
                value={
                  <a
                    href="/api/stripe/portal"
                    className="text-primary hover:underline font-medium"
                  >
                    View invoices →
                  </a>
                }
              />
            </dl>
          </div>

          <div className="flex gap-2">
            <Button
              className="flex-1 h-11 brand-gradient border-0 shadow-lg shadow-teal-500/20"
              asChild
            >
              <Link href="/dashboard">
                Go to Dashboard
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
            <Button variant="outline" className="flex-1 h-11" asChild>
              <Link href="/features">Explore Features</Link>
            </Button>
          </div>

          <p className="text-[11px] text-center text-muted-foreground">
            Need help?{" "}
            <a
              href="mailto:support@masteralp.com"
              className="underline hover:text-foreground"
            >
              Contact our support team.
            </a>
          </p>
        </CardContent>
      </Card>
    </AuthShell>
  );
}

function Row({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between border-b border-border/40 last:border-0 pb-2 last:pb-0 gap-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium text-foreground text-right min-w-0 truncate">
        {value}
      </dd>
    </div>
  );
}
