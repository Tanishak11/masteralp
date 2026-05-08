"use client";

import { useState } from "react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import { Check, ArrowRight, Sparkles, ChevronDown } from "lucide-react";
import { PLANS as PLAN_DATA } from "@/lib/plans";

const FAQS = [
  {
    q: "What is MasterAlp?",
    a: "MasterAlp is an adaptive, confidence-aware learning platform built for higher education. It helps students master concepts through personalized study plans, and gives professors real-time insight into class understanding.",
  },
  {
    q: "How does the adaptive learning work?",
    a: "Every answer carries a confidence rating. Our engine detects misconceptions, knowledge gaps, and calibration drift, then continuously personalizes your path to focus on what you need next.",
  },
  {
    q: "Can I try MasterAlp for free?",
    a: "Yes — create a free account and explore the core experience. Upgrade when you're ready to unlock your role's full toolkit. Cancel anytime.",
  },
  {
    q: "Do you offer institutional pricing?",
    a: "Absolutely. Institutions get bulk-seat pricing, dedicated onboarding, custom pilots, and a success manager. Visit our Contact page to start a conversation.",
  },
  {
    q: "What about teaching assistants and admins?",
    a: "TA and university-admin accounts aren't charged and are paywall-exempt.",
  },
  {
    q: "Is my course data used to train AI models?",
    a: "Never. MasterAlp does not train models on your data. See our Security page for full details.",
  },
];

export default function PricingPage() {
  const [cycle, setCycle] = useState<"monthly" | "annual">("monthly");

  // 2026-05 audit P1-13: pricing rationalised. Student is free with a
  // professor's join code; Professor is the entry-paid SKU; Institution
  // is the volume SKU. Monthly/annual toggle now changes a real number
  // (Professor) and a label (Institution) — the previous hard-coded
  // $192 mismatched the $20×12=$240 monthly figure.
  const plans = [
    {
      ...PLAN_DATA.Student,
      badge: null,
      price: PLAN_DATA.Student.price,
      priceSuffix: PLAN_DATA.Student.priceSuffix,
      cta: { label: "Join with a code", href: "/student/join" },
      highlight: false,
    },
    {
      ...PLAN_DATA.Professor,
      badge: "Most popular",
      price: cycle === "monthly" ? "$200" : "$1,920",
      priceSuffix:
        cycle === "monthly"
          ? "per professor / month — students included"
          : "per professor / year — students included (save 20%)",
      cta: { label: "Run a 4-week pilot", href: "/contact" },
      highlight: true,
    },
    {
      ...PLAN_DATA.Institution,
      badge: null,
      price: "Custom",
      priceSuffix: "department, school, or district pricing",
      cta: { label: "Talk to us", href: "/contact" },
      highlight: false,
    },
  ];

  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-teal-50/40 via-background to-background dark:from-teal-950/20" />
        <div className="max-w-7xl mx-auto px-6 pt-20 pb-10 text-center">
          <p className="text-sm font-semibold text-primary mb-4">
            Transparent pricing for every learner.
          </p>
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.05] mb-6 text-balance">
            Simple pricing.
            <br />
            <span className="text-primary">Powerful results.</span>
          </h1>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto leading-relaxed mb-10">
            Choose the plan that&apos;s right for you.
          </p>

          {/* Monthly / Annual toggle (visual) */}
          <div className="inline-flex items-center rounded-full border border-border bg-card p-1 text-sm">
            {(["monthly", "annual"] as const).map((c) => (
              <button
                key={c}
                onClick={() => setCycle(c)}
                className={cn(
                  "px-5 py-1.5 rounded-full font-medium transition-all",
                  cycle === c
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {c === "monthly" ? "Monthly" : "Annual (Save 20%)"}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* PRICING TIERS */}
      <section className="max-w-7xl mx-auto px-6 pb-20">
        <div className="grid md:grid-cols-3 gap-6">
          {plans.map((plan) => (
            <div
              key={plan.name}
              className={cn(
                "relative rounded-2xl border bg-card p-7 flex flex-col transition-all",
                plan.highlight
                  ? "border-primary/40 ring-2 ring-primary/15 shadow-xl shadow-primary/10 md:-translate-y-2"
                  : "border-border/60 hover:shadow-lg hover:-translate-y-0.5",
              )}
            >
              {plan.badge && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <span className="inline-flex items-center gap-1 rounded-full brand-gradient px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-white shadow-md">
                    <Sparkles className="h-3 w-3" />
                    {plan.badge}
                  </span>
                </div>
              )}

              <div className="mb-5">
                <h2 className="text-lg font-bold tracking-tight mb-1">
                  {plan.name}
                </h2>
                <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                  {plan.tagline}
                </p>
              </div>

              <div className="mb-6">
                <div className="flex items-baseline gap-2">
                  <span className="text-4xl font-bold tracking-tight tabular-nums">
                    {plan.price}
                  </span>
                  {plan.price.startsWith("$") && (
                    <span className="text-sm text-muted-foreground">
                      /{cycle === "monthly" ? "mo" : "yr"}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">
                  {plan.priceSuffix}
                </p>
              </div>

              <Link
                href={plan.cta.href}
                className={cn(
                  buttonVariants({
                    variant: plan.highlight ? "default" : "outline",
                    size: "lg",
                  }),
                  "w-full mb-6",
                  plan.highlight &&
                    "brand-gradient border-0 shadow-lg shadow-teal-500/20",
                )}
              >
                {plan.cta.label}
              </Link>

              <ul className="space-y-2.5 flex-1">
                {plan.features.map((feature) => (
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
          ))}
        </div>

        <p className="text-xs text-center text-muted-foreground mt-10">
          All plans include a 14-day money-back guarantee.
        </p>
      </section>

      {/* FAQ */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-3xl mx-auto px-6 py-20">
          <h2 className="text-2xl md:text-3xl font-bold tracking-tight mb-10 text-center">
            Frequently asked questions
          </h2>
          <ul className="space-y-3">
            {FAQS.map((faq, i) => (
              <FAQItem key={i} q={faq.q} a={faq.a} />
            ))}
          </ul>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="border-t border-border/60">
        <div className="max-w-7xl mx-auto px-6 py-20 text-center">
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-4">
            Still have questions?
          </h2>
          <p className="text-muted-foreground mb-8 max-w-lg mx-auto">
            Our team is happy to walk you through MasterAlp or discuss
            institution pricing.
          </p>
          <Link
            href="/contact"
            className={cn(
              buttonVariants({ size: "lg" }),
              "brand-gradient h-12 px-8 border-0 shadow-lg shadow-teal-500/20",
            )}
          >
            Talk to sales <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </div>
      </section>
    </>
  );
}

function FAQItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="rounded-xl border border-border/60 bg-card">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-4 p-5 text-left"
      >
        <span className="text-sm font-semibold">{q}</span>
        <ChevronDown
          className={cn(
            "h-4 w-4 text-muted-foreground shrink-0 transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      {open && (
        <div className="px-5 pb-5 text-sm text-muted-foreground leading-relaxed">
          {a}
        </div>
      )}
    </li>
  );
}
