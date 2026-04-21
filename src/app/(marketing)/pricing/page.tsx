import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import { Check, ArrowRight, Sparkles } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Pricing — MasterAlp",
  description:
    "Simple, transparent pricing for individual professors and institutions. Start free, scale when you're ready.",
};

const PLANS = [
  {
    name: "Free",
    tagline: "For solo professors trying MasterAlp with one course",
    price: "$0",
    priceSuffix: "forever",
    cta: { label: "Start free", href: "/register" },
    ctaVariant: "outline" as const,
    highlight: false,
    features: [
      "1 course",
      "Up to 50 enrolled students",
      "Confidence-based assessments",
      "AI explanations & study plans",
      "Materials upload (5 GB)",
      "Mastery + calibration analytics",
      "Email support",
    ],
    notIncluded: ["LMS integrations", "Custom branding", "SSO / SAML", "Audit logs"],
  },
  {
    name: "Pro",
    tagline: "For active teachers running multiple courses",
    price: "$29",
    priceSuffix: "/ professor / month",
    cta: { label: "Start 14-day trial", href: "/register?plan=pro" },
    ctaVariant: "default" as const,
    highlight: true,
    features: [
      "Unlimited courses",
      "Up to 500 students per course",
      "Everything in Free, plus:",
      "Adaptive plan regeneration",
      "Misconception taxonomy + targeting",
      "Materials knowledge graph",
      "Question-level traceability",
      "Materials upload (50 GB)",
      "Priority email support",
      "Quarterly product roadmap input",
    ],
    notIncluded: ["SSO / SAML", "Custom data residency"],
  },
  {
    name: "Institution",
    tagline: "For departments, schools, and universities",
    price: "Custom",
    priceSuffix: "contact for quote",
    cta: { label: "Talk to sales", href: "/contact" },
    ctaVariant: "outline" as const,
    highlight: false,
    features: [
      "Unlimited everything",
      "Multi-tenant deployment",
      "SSO / SAML / OIDC",
      "Canvas + LMS integrations",
      "Custom data residency",
      "Audit log export",
      "FERPA + GDPR compliance pack",
      "Dedicated success manager",
      "Onboarding workshops",
      "SLA-backed uptime",
      "Custom AI provider configuration",
    ],
    notIncluded: [],
  },
];

const FAQS = [
  {
    q: "Is there a free trial of Pro?",
    a: "Yes — every new account gets a 14-day Pro trial automatically when you sign up. No credit card required to start.",
  },
  {
    q: "How is a 'professor' counted for billing?",
    a: "A professor is any account with the PROFESSOR or TEACHING_ASSISTANT role that has at least one active course in the billing month. Inactive accounts aren't counted.",
  },
  {
    q: "Do students need their own license?",
    a: "No. Student accounts are free and unlimited on every plan. You only pay for professors who actively use MasterAlp to teach.",
  },
  {
    q: "Can I bring my own AI provider?",
    a: "Yes. MasterAlp works with OpenAI, Anthropic Claude, and Google Gemini out of the box. Institution plans can configure on-premise or private endpoints (e.g. Azure OpenAI). Pro plans use our shared OpenAI integration.",
  },
  {
    q: "Is my course data used to train AI models?",
    a: "Never. MasterAlp does not train models on your data. AI calls go to your chosen provider and are not retained by MasterAlp beyond the time needed to generate the response. See our Security page for details.",
  },
  {
    q: "What happens to my data if I cancel?",
    a: "Your courses, materials, and student data are exportable as JSON or CSV at any time. After cancellation, your data is retained for 30 days and then permanently deleted unless you request earlier deletion.",
  },
  {
    q: "Do you offer educational discounts?",
    a: "Yes. K-12 institutions and accredited public universities receive 30% off Institution pricing. Reach out via the contact page for a quote.",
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
          Start free.
          <br />
          <span className="text-muted-foreground/60">Scale when you&rsquo;re ready.</span>
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto leading-relaxed">
          Free for individual professors. Affordable for active teachers.
          Custom for institutions. Students are always free.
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

      {/* Comparison strip */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-4xl mx-auto px-6 py-16 text-center">
          <h2 className="text-2xl font-bold tracking-tight mb-4">
            Students never pay
          </h2>
          <p className="text-muted-foreground leading-relaxed">
            MasterAlp is built around the idea that the people who benefit most from
            adaptive learning should never face a paywall. Every plan includes
            unlimited free student accounts. You only pay for the professors
            actively using the platform to teach.
          </p>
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
