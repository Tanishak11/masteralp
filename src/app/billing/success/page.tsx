import Link from "next/link";
import { redirect } from "next/navigation";
import type Stripe from "stripe";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { stripe } from "@/lib/stripe";
import { logger } from "@/lib/logger";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle2 } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";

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
      const checkoutSession = await stripe.checkout.sessions.retrieve(session_id);
      if (checkoutSession.payment_status === "paid") {
        await db.user.update({
          where: { id: session.user.id },
          data: {
            paymentStatus: "PAID",
            stripeSubscriptionId:
              typeof checkoutSession.subscription === "string"
                ? checkoutSession.subscription
                : (checkoutSession.subscription as Stripe.Subscription | null)?.id,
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

  return (
    <AuthShell
      step={3}
      stepsComplete
      heroTitle="You're all set."
      heroSubtitle="Welcome to MasterAlp."
      heroDescription="Your subscription is active. Head to your dashboard to start building, studying, or grading."
    >
      <Card className="border-0 shadow-none">
        <CardHeader className="px-0 pb-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-full bg-emerald-500/10 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <CardTitle className="text-2xl font-semibold tracking-tight">
                You&apos;re subscribed
              </CardTitle>
              <CardDescription>
                Thanks for supporting MasterAlp.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="px-0 space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Your subscription is active. You&apos;ll get an email receipt from
            Stripe shortly. You can manage billing any time from your settings.
          </p>
          <Button className="w-full h-11" asChild>
            <Link href="/dashboard">Go to dashboard</Link>
          </Button>
        </CardContent>
      </Card>
    </AuthShell>
  );
}
