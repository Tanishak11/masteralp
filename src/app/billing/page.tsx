import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SubscribeButton, ManageSubscriptionButton } from "./subscribe-button";
import { GraduationCap } from "lucide-react";

export const metadata = { title: "Billing" };

export default async function BillingPage() {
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
    // Admins and exempt users don't belong here — keep the route usable for
    // "Manage subscription" but send the happy-path to their dashboard.
    if (user.role === "UNIVERSITY_ADMIN") redirect("/admin/overview");
    redirect("/dashboard");
  }

  const roleLabel =
    user.role === "PROFESSOR"
      ? "Professor"
      : user.role === "STUDENT"
        ? "Student"
        : user.role.toLowerCase();

  const isCancelled = user.paymentStatus === "CANCELLED";

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center">
          <img src="/logo-horizontal.png" alt="MasterAlp" className="h-24 w-auto" />
        </div>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-start justify-between">
              <div>
                <CardTitle className="text-xl">
                  {isCancelled ? "Reactivate your subscription" : "Subscribe to continue"}
                </CardTitle>
                <CardDescription className="mt-1">
                  {isCancelled
                    ? "Your subscription ended. Re-subscribe to regain access."
                    : "A monthly subscription unlocks MasterAlp for your role."}
                </CardDescription>
              </div>
              <Badge variant="outline" className="shrink-0">
                {roleLabel}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="text-xs text-muted-foreground space-y-1">
              <div>
                <span className="text-foreground font-medium">{user.name}</span>
                <span className="ml-1">·</span>
                <span className="ml-1">{user.email}</span>
              </div>
              <div>
                Status:{" "}
                <span className={isCancelled ? "text-destructive" : "text-amber-600 dark:text-amber-400"}>
                  {user.paymentStatus}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground space-y-1.5">
              <p>
                Payment is handled by <strong>Stripe</strong>. MasterAlp never sees your
                card details.
              </p>
              <p>Have a promo code? You&apos;ll enter it on the next screen.</p>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <SubscribeButton label={isCancelled ? "Reactivate" : "Subscribe"} />
              {user.stripeCustomerId && isCancelled ? <ManageSubscriptionButton /> : null}
            </div>
          </CardContent>
        </Card>

        <p className="text-center text-[11px] text-muted-foreground">
          Need help? Email{" "}
          <a
            href="mailto:support@masteralp.com"
            className="underline hover:text-foreground"
          >
            support@masteralp.com
          </a>
        </p>
      </div>
    </div>
  );
}
