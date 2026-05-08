"use client";

import { useState } from "react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import {
  Brain,
  BookOpen,
  Target,
  Sparkles,
  BarChart3,
  ShieldCheck,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";

const TABS = ["All Features", "For Students", "For Professors", "Platform"] as const;
type Tab = (typeof TABS)[number];

type Feature = {
  icon: React.ComponentType<{ className?: string }>;
  tab: Exclude<Tab, "All Features">;
  title: string;
  body: string;
  bullets: string[];
};

const FEATURES: Feature[] = [
  {
    icon: Brain,
    tab: "For Students",
    title: "Adaptive Learning Engine",
    body: "Adjusts to each learner's knowledge and confidence in real time.",
    bullets: ["Confidence-aware scoring", "Dynamic difficulty", "Misconception tracking"],
  },
  {
    icon: BookOpen,
    tab: "For Students",
    title: "Personalized Study Plans",
    body: "AI-powered study plans that optimize your time and improve outcomes.",
    bullets: ["Daily plan updates", "Weekly goal setting", "Focus-area recommendations"],
  },
  {
    icon: Target,
    tab: "For Students",
    title: "Mastery-Based Progress",
    body: "Move forward when you're ready — not just after a fixed content window.",
    bullets: ["Mastery thresholds", "Retention checks", "Calibration coaching"],
  },
  {
    icon: Sparkles,
    tab: "For Professors",
    title: "Smart Practice",
    body: "Target weak areas with intelligent question selection and AI-generated drills.",
    bullets: ["Auto-generated questions", "Topic targeting", "Handwritten upload grading"],
  },
  {
    icon: BarChart3,
    tab: "For Professors",
    title: "Real-Time Analytics",
    body: "Actionable insight for learners and educators — updated instantly.",
    bullets: ["Class-wide mastery", "At-risk alerts", "Confidence distribution"],
  },
  {
    icon: ShieldCheck,
    tab: "Platform",
    title: "Seamless Integrations",
    body: "Works with your LMS and favorite tools, with enterprise-grade security.",
    bullets: ["Canvas LMS", "SSO (SAML/OIDC)", "FERPA-aligned data practices"],
  },
];

export default function FeaturesPage() {
  const [tab, setTab] = useState<Tab>("All Features");
  const [selectedIdx, setSelectedIdx] = useState(0);

  const visible = FEATURES.filter((f) =>
    tab === "All Features" ? true : f.tab === tab,
  );

  const selected = visible[selectedIdx] ?? visible[0];

  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden gradient-hero-dark">
        <div className="relative z-10 max-w-7xl mx-auto px-6 pt-24 pb-16 text-center text-white">
          <p className="text-sm font-semibold text-teal-300 mb-3">
            Built for every learner.
          </p>
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.05] mb-6 text-balance">
            Powerful features.
            <br />
            <span className="text-teal-300">Personalized learning.</span>
          </h1>
          <p className="text-lg text-white/75 max-w-2xl mx-auto leading-relaxed mb-10">
            Everything you need to teach, learn, and master — all in one
            intelligent platform.
          </p>

          <div className="inline-flex flex-wrap items-center justify-center gap-1 rounded-full bg-white/10 backdrop-blur border border-white/20 p-1">
            {TABS.map((t) => (
              <button
                key={t}
                onClick={() => {
                  setTab(t);
                  setSelectedIdx(0);
                }}
                className={cn(
                  "px-4 py-1.5 rounded-full text-sm font-medium transition-all",
                  tab === t
                    ? "bg-white text-slate-900 shadow"
                    : "text-white/70 hover:text-white",
                )}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* TWO-COLUMN FEATURE EXPLORER */}
      <section className="max-w-7xl mx-auto px-6 py-20">
        <div className="grid lg:grid-cols-[1.1fr_1fr] gap-10 items-start">
          <ul className="space-y-2">
            {visible.map((f, i) => {
              const isActive = i === selectedIdx;
              return (
                <li key={f.title}>
                  <button
                    onClick={() => setSelectedIdx(i)}
                    className={cn(
                      "w-full text-left rounded-2xl border p-5 transition-all",
                      isActive
                        ? "border-primary/40 bg-primary/[0.04] shadow-md shadow-primary/5"
                        : "border-border/60 bg-card hover:border-border",
                    )}
                  >
                    <div className="flex items-start gap-4">
                      <div
                        className={cn(
                          "h-11 w-11 rounded-xl flex items-center justify-center shrink-0",
                          isActive
                            ? "bg-gradient-to-br from-teal-400 to-blue-500"
                            : "bg-muted",
                        )}
                      >
                        <f.icon
                          className={cn(
                            "h-5 w-5",
                            isActive ? "text-white" : "text-muted-foreground",
                          )}
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-base font-semibold mb-0.5">
                          {f.title}
                        </p>
                        <p className="text-sm text-muted-foreground leading-relaxed">
                          {f.body}
                        </p>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="lg:sticky lg:top-20 isometric-blob">
            <div className="relative rounded-2xl border border-border bg-card shadow-xl shadow-teal-500/10 p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold">
                    {selected?.title ?? "Study Plan"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Confidence-aware insights
                  </p>
                </div>
                <div className="h-10 w-10 rounded-lg bg-gradient-to-br from-teal-400 to-blue-500 flex items-center justify-center text-white">
                  {selected ? (
                    <selected.icon className="h-5 w-5" />
                  ) : (
                    <Sparkles className="h-5 w-5" />
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-border/60 bg-muted/30 p-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold">Weekly plan</p>
                  <span className="text-[10px] text-muted-foreground">
                    Mon → Sun
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {[82, 74, 91, 65, 88, 42, 70].map((v, i) => (
                    <div key={i} className="flex flex-col items-center gap-1">
                      <div className="h-20 w-full rounded-md bg-muted relative overflow-hidden">
                        <div
                          className="absolute inset-x-0 bottom-0 rounded-md bg-gradient-to-t from-teal-400 to-blue-500"
                          style={{ height: `${v}%` }}
                        />
                      </div>
                      <span className="text-[9px] text-muted-foreground">
                        {["M", "T", "W", "T", "F", "S", "S"][i]}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <ul className="space-y-2">
                {(selected?.bullets ?? []).map((b) => (
                  <li key={b} className="flex items-start gap-2 text-sm">
                    <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>

              <div className="rounded-xl bg-gradient-to-br from-teal-50 to-blue-50 dark:from-teal-950/30 dark:to-blue-950/30 p-4 flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <Sparkles className="h-4 w-4 text-primary" />
                </div>
                <p className="text-xs leading-snug">
                  <span className="font-semibold">Focus today:</span> 3 concepts
                  surfaced from yesterday&apos;s session.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-7xl mx-auto px-6 py-20 text-center">
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-4 text-balance">
            Ready to experience the difference?
          </h2>
          <p className="text-muted-foreground mb-8 max-w-lg mx-auto">
            Create a free account and see how adaptive learning feels.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-3">
            <Link
              href="/register"
              className={cn(
                buttonVariants({ size: "lg" }),
                "brand-gradient h-12 px-8 border-0 shadow-lg shadow-teal-500/20",
              )}
            >
              Get Started Free <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
            <Link
              href="/pricing"
              className={cn(
                buttonVariants({ size: "lg", variant: "outline" }),
                "h-12 px-8",
              )}
            >
              See Pricing
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
