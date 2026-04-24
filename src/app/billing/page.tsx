import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireApproved } from "@/lib/auth-approved";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SubscribeButton, ManageSubscriptionButton } from "./subscribe-button";
import { PromoForm } from "./promo-form";
import { Check, Sparkles } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignOutLink } from "@/components/auth/sign-out-link";
import { planForRole, PLANS } from "@/lib/plans";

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
  const otherPlan = user.role === "STUDENT" ? PLANS.Professor : PLANS.Student;
  const institutionPlan = PLANS.Institution;

  return (
    <AuthShell
      step={3}
      heroTitle="One subscription,"
      heroSubtitle="full access."
      heroDescription="Unlock every assessment, study plan, and grading tool MasterAlp has for your role. Cancel any time from the Stripe portal."
      formMaxWidth="md"
      footer={<SignOutLink label="Not now — sign out" />}
      showTrustStrip={false}
    >
      <Card className="border-0 shadow-none bg-transparent">
        <CardHeader className="px-0 pb-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle className="text-2xl font-bold tracking-tight">
                {isCancelled
                  ? "Reactivate your subscription"
                  : "Subscribe to continue"}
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
          {/* Featured price block */}
          <div className="relative rounded-2xl border-2 border-primary/40 bg-gradient-to-br from-primary/[0.04] via-background to-background p-5 space-y-4 shadow-lg shadow-teal-500/5">
            <div className="absolute -top-2.5 left-4">
              <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary-foreground">
                <Sparkles className="h-3 w-3" />
                Most popular
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="text-sm font-semibold text-primary">
                  {plan.name} Plan
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {plan.priceSuffix}
                </div>
              </div>
              <div className="flex items-baseline gap-1.5 mt-1">
                <span className="text-4xl font-bold tracking-tight tabular-nums">
                  {plan.price}
                </span>
                <span className="text-sm text-muted-foreground">/ month</span>
              </div>
            </div>

            <ul className="space-y-2.5">
              {plan.billingHighlights.map((feature) => (
                <li
                  key={feature}
                  className="flex items-start gap-2.5 text-sm"
                >
                  <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  <span className="leading-snug">{feature}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Identity + status */}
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
            <SubscribeButton
              label={isCancelled ? "Reactivate subscription" : "Subscribe"}
            />
            {user.stripeCustomerId && isCancelled ? (
              <ManageSubscriptionButton />
            ) : null}
          </div>

          {/* Pilot promo code — hidden by default to keep the paywall
              surface clean for non-pilot users. When a valid code is
              entered the user is marked EXEMPT and skips Stripe
              entirely. */}
          <PromoForm />

          {/* Other plans (decorative) */}
          <div className="pt-4 border-t border-border/60 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Other plans
            </p>
            <div className="grid grid-cols-2 gap-3">
              <PlanMini
                title={otherPlan.name}
                price={otherPlan.price}
                tagline={otherPlan.tagline}
              />
              <PlanMini
                title={institutionPlan.name}
                price={institutionPlan.price}
                tagline="For schools & departments"
                cta={{ label: "Contact Sales", href: "/contact" }}
              />
            </div>
          </div>

          <p className="text-[11px] text-muted-foreground leading-relaxed">
            Payment is handled by{" "}
            <strong className="text-foreground/80">Stripe</strong> — MasterAlp
            never sees your card details. Have a promo code? You&apos;ll enter
            it on the next screen.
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

function PlanMini({
  title,
  price,
  tagline,
  cta,
}: {
  title: string;
  price: string;
  tagline: string;
  cta?: { label: string; href: string };
}) {
  return (
    <div className="rounded-xl border border-border/60 bg-card p-3 space-y-1.5">
      <p className="text-xs font-semibold">{title}</p>
      <div className="flex items-baseline gap-1">
        <span className="text-lg font-bold tracking-tight tabular-nums">
          {price}
        </span>
        {price.startsWith("$") && (
          <span className="text-[10px] text-muted-foreground">/mo</span>
        )}
      </div>
      <p className="text-[10px] text-muted-foreground leading-snug line-clamp-2">
        {tagline}
      </p>
      {cta && (
        <Link
          href={cta.href}
          className="text-[11px] text-primary font-medium hover:underline inline-block pt-1"
        >
          {cta.label} →
        </Link>
      )}
    </div>
  );
}
