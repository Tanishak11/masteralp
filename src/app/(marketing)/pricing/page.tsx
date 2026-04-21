import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import { Check, ArrowRight, Sparkles } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Pricing — MasterAlp",
  description:
    "Simple monthly pricing for students and professors. Custom deployments for institutions.",
};

const PLANS = [
  {
    name: "Student",
    tagline: "For students who want to actually understand their course",
    price: "$20",
    priceSuffix: "per student / month",
    cta: { label: "Start learning", href: "/register" },
    ctaVariant: "outline" as const,
    highlight: false,
    features: [
      "Confidence-based assessments",
      "AI-generated study plans & explanations",
      "Handwritten answer uploads + AI vision grading",
      "Course materials knowledge graph",
      "Personalized practice on your weak areas",
      "Calibration coaching after every response",
      "Mastery path that adapts after every assessment",
    ],
  },
  {
    name: "Professor",
    tagline: "For teachers who want every student to learn, not just the top half",
    price: "$20",
    priceSuffix: "per professor / month",
    cta: { label: "Subscribe", href: "/register" },
    ctaVariant: "default" as const,
    highlight: true,
    features: [
      "Everything in Student, plus:",
      "Misconception detection across your class",
      "Class mastery + calibration analytics",
      "Manual grading UI with AI-assisted scoring for handwritten work",
      "Canvas LMS integration (roster sync + grade passback)",
      "AI-generated class performance summaries",
      "Export grades and reports as CSV",
    ],
  },
  {
    name: "Institution",
    tagline: "For departments, schools, and districts",
    price: "Custom",
    priceSuffix: "volume pricing & onboarding",
    cta: { label: "Talk to sales", href: "/contact" },
    ctaVariant: "outline" as const,
    highlight: false,
    features: [
      "Bulk seat pricing",
      "Guided onboarding and training",
      "Custom pilot program",
      "Dedicated success manager",
      "Procurement & invoicing support",
    ],
  },
];

const FAQS = [
  {
    q: "Do students and professors pay the same rate?",
    a: "Yes. Both are $20/month — students subscribe on their own, professors either self-subscribe or get covered by an institution plan.",
  },
  {
    q: "What about teaching assistants and admins?",
    a: "Free. TA and university-admin accounts aren't charged and are exempt from the paywall.",
  },
  {
    q: "Can I cancel anytime?",
    a: "Yes — cancel from the Stripe customer portal and your subscription ends at the close of the current billing cycle. You keep access until then.",
  },
  {
    q: "Is my course data used to train AI models?",
    a: "Never. MasterAlp does not train models on your data. AI calls go to your chosen provider and are not retained by MasterAlp beyond the time needed to generate the response. See our Security page for details.",
  },
  {
    q: "What happens to my data if I cancel?",
    a: "Your courses, materials, and student data are exportable as JSON or CSV at any time. After cancellation, your data is retained for 30 days and then permanently deleted unless you request earlier deletion.",
  },
];

export default function PricingPage() {
  return (
    <>
      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-20 pb-12 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-muted/50 px-3 py-1 text-sm text-muted-foreground mb-6">
          <Sparkles className="h-3.5 w-3.5" />
          Simple, transparent pricing
        </div>
        <h1 className="text-5xl font-bold tracking-tight leading-[1.1] mb-6">
          Pricing that respects
          <br />
          <span className="text-muted-foreground/60">teachers and students.</span>
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto leading-relaxed">
          Students and professors: $20/month. Institutions: let&rsquo;s talk.
          No hidden fees, no surprise upgrades.
        </p>
      </section>

      {/* Pricing tiers */}
      <section className="max-w-6xl mx-auto px-6 pb-20">
        <div className="grid md:grid-cols-3 gap-6">
          {PLANS.map((plan) => (
            <div
              key={plan.name}
              className={cn(
                "rounded-2xl border bg-background p-8 flex flex-col",
                plan.highlight
                  ? "border-primary/40 ring-1 ring-primary/20 shadow-lg shadow-primary/5"
                  : "border-border/60",
              )}
            >
              {plan.highlight && (
                <div className="inline-flex items-center gap-1 self-start rounded-full bg-primary/10 text-primary px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider mb-4">
                  Most popular
                </div>
              )}
              <div className="mb-6">
                <h2 className="text-xl font-semibold tracking-tight mb-1">{plan.name}</h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {plan.tagline}
                </p>
              </div>

              <div className="mb-6">
                <div className="flex items-baseline gap-2">
                  <span className="text-4xl font-bold tracking-tight tabular-nums">
                    {plan.price}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">{plan.priceSuffix}</p>
              </div>

              <Link
                href={plan.cta.href}
                className={cn(
                  buttonVariants({ variant: plan.ctaVariant, size: "lg" }),
                  "w-full mb-8",
                )}
              >
                {plan.cta.label}
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>

              <ul className="space-y-3 flex-1">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5 text-sm">
                    <Check className="h-4 w-4 text-success mt-0.5 shrink-0" />
                    <span className="leading-snug">{feature}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="max-w-3xl mx-auto px-6 py-20">
        <h2 className="text-2xl font-bold tracking-tight mb-10 text-center">
          Frequently asked questions
        </h2>
        <ul className="space-y-6">
          {FAQS.map((faq) => (
            <li key={faq.q} className="border-b border-border/60 pb-6 last:border-0">
              <h3 className="text-base font-semibold mb-2">{faq.q}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{faq.a}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* Final CTA */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-20 text-center">
          <h2 className="text-3xl font-bold tracking-tight mb-4">
            Still have questions?
          </h2>
          <p className="text-muted-foreground mb-8 max-w-lg mx-auto">
            Our team is happy to walk you through MasterAlp, discuss institution
            pricing, or set up a tailored demo for your department.
          </p>
          <Link
            href="/contact"
            className={cn(buttonVariants({ size: "lg" }), "h-12 px-8")}
          >
            Talk to sales <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </div>
      </section>
    </>
  );
}
