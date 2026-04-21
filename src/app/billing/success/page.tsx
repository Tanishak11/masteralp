import Link from "next/link";
import { redirect } from "next/navigation";
import type Stripe from "stripe";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { stripe } from "@/lib/stripe";
import { logger } from "@/lib/logger";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { GraduationCap, CheckCircle2 } from "lucide-react";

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
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center">
          <img src="/logo-horizontal.png" alt="MasterAlp" className="h-24 w-auto" />
        </div>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-emerald-500/10 flex items-center justify-center">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <CardTitle>You&apos;re subscribed</CardTitle>
                <CardDescription>Thanks for supporting MasterAlp.</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Your subscription is active. You&apos;ll get an email receipt from Stripe
              shortly. You can manage billing any time from your settings.
            </p>
            <Button asChild>
              <Link href="/dashboard">Go to dashboard</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
