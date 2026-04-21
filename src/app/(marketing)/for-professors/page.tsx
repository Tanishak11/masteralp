import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import {
  ArrowRight,
  ClipboardList,
  Brain,
  AlertTriangle,
  BarChart3,
  Sparkles,
  Network,
  Clock,
  CheckCircle2,
  GraduationCap,
} from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "For professors — MasterAlp",
  description:
    "MasterAlp gives professors the analytics to find struggling students early, the tools to intervene effectively, and the evidence to prove their teaching works.",
};

const STEPS = [
  {
    n: "01",
    icon: ClipboardList,
    title: "Build a confidence-based assessment",
    body: "Create a quiz, exam, or benchmark in the visual editor — or generate one from your uploaded materials with AI. Every question collects a confidence rating alongside the answer.",
  },
  {
    n: "02",
    icon: Brain,
    title: "MasterAlp diagnoses what students actually know",
    body: "Confidence-aware grading separates careless slips from real misconceptions. Auto-classification labels every wrong answer (conceptual, procedural, computational, careless, prerequisite gap).",
  },
  {
    n: "03",
    icon: AlertTriangle,
    title: "Get an early warning before students fall behind",
    body: "Misconception clusters, declining mastery, and confidence drift surface in your overview. One-click intervention messaging reaches struggling students before the next exam.",
  },
  {
    n: "04",
    icon: BarChart3,
    title: "Prove your teaching works",
    body: "Per-concept mastery heatmaps, calibration distributions, and remediation effectiveness tracking give you the data to show what worked — and what to change.",
  },
];

const TIME_SAVERS = [
  {
    title: "Generate assessments from your own materials",
    body: "Upload a chapter, slide deck, or lecture notes. MasterAlp extracts topics and concepts, then generates a quiz grounded in your actual content — not generic AI output.",
    icon: Sparkles,
  },
  {
    title: "Stop hand-grading short-answer questions",
    body: "AI grading with explainable scoring rubrics. Override individual scores with a click. Final say always belongs to the professor.",
    icon: CheckCircle2,
  },
  {
    title: "Replace boilerplate study advice",
    body: "MasterAlp writes personalized study plans for each student based on their confidence patterns and error types. You get the credit. They get the help.",
    icon: GraduationCap,
  },
  {
    title: "Find at-risk students automatically",
    body: "No more weekly gradebook scans. MasterAlp surfaces students whose mastery is slipping, whose calibration is drifting, or whose confidence-incorrect rate is climbing.",
    icon: Clock,
  },
];

const QUOTE_BENEFITS = [
  "Detect misconceptions across your entire class",
  "Send early-intervention messages with one click",
  "Generate AI-graded assessments from your own materials",
  "See per-concept mastery for every student",
  "Approve or deny retake requests with structured policies",
  "Export grades and analytics to CSV at any time",
  "Canvas LMS roster sync and grade passback",
  "Multi-course management from one professor account",
];

export default function ForProfessorsPage() {
  return (
    <>
      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-20 pb-16">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-muted/50 px-3 py-1 text-sm text-muted-foreground mb-6">
            <Sparkles className="h-3.5 w-3.5" />
            For professors who care about outcomes
          </div>
          <h1 className="text-5xl font-bold tracking-tight leading-[1.1] mb-6">
            Stop guessing why
            <br />
            <span className="text-muted-foreground/60">
              students struggle.
            </span>
          </h1>
          <p className="text-xl text-muted-foreground mb-8 max-w-2xl leading-relaxed">
            MasterAlp gives you the analytics to identify struggling students early,
            the tools to intervene effectively, and the evidence to prove your
            teaching works.
          </p>
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <Link
              href="/register"
              className={cn(buttonVariants({ size: "lg" }), "h-12 px-8")}
            >
              Start free <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
            <Link
              href="/contact"
              className={cn(
                buttonVariants({ size: "lg", variant: "outline" }),
                "h-12 px-8",
              )}
            >
              Book a 20-min demo
            </Link>
          </div>
        </div>
      </section>

      {/* The 4-step flow */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-20">
          <div className="text-center mb-12">
            <h2 className="text-2xl font-bold tracking-tight mb-3">
              How MasterAlp fits into your teaching
            </h2>
            <p className="text-muted-foreground max-w-xl mx-auto">
              Four steps from a single uploaded file to a class that actually
              improves.
            </p>
          </div>
          <div className="space-y-6 max-w-3xl mx-auto">
            {STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.n}
                  className="flex gap-6 rounded-2xl border border-border/60 bg-background p-6"
                >
                  <div className="flex flex-col items-center shrink-0">
                    <span className="text-xs font-semibold text-muted-foreground tabular-nums mb-2">
                      {step.n}
                    </span>
                    <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                      <Icon className="h-5 w-5 text-primary" />
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold mb-2">{step.title}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      {step.body}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Time savers */}
      <section className="border-t border-border/60">
        <div className="max-w-6xl mx-auto px-6 py-20">
          <div className="text-center mb-12">
            <h2 className="text-2xl font-bold tracking-tight mb-3">
              Win back hours every week
            </h2>
            <p className="text-muted-foreground max-w-xl mx-auto">
              MasterAlp automates the parts of teaching that are repetitive,
              data-intensive, or impossible to do at scale by hand.
            </p>
          </div>
          <div className="grid md:grid-cols-2 gap-6">
            {TIME_SAVERS.map((t) => {
              const Icon = t.icon;
              return (
                <div
                  key={t.title}
                  className="rounded-xl border border-border/60 bg-background p-6"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center">
                      <Icon className="h-4 w-4 text-primary" />
                    </div>
                    <h3 className="text-base font-semibold">{t.title}</h3>
                  </div>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {t.body}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Materials story */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-20">
          <div className="grid md:grid-cols-2 gap-12 items-center">
            <div>
              <div className="h-12 w-12 rounded-xl bg-info/10 flex items-center justify-center mb-5">
                <Network className="h-6 w-6 text-info" />
              </div>
              <h2 className="text-2xl font-bold tracking-tight mb-4">
                Your course materials become your most powerful asset
              </h2>
              <p className="text-muted-foreground mb-4 leading-relaxed">
                Upload PDFs, slides, lecture notes, or markdown. MasterAlp extracts
                topics, concepts, formulas, and learning objectives — and links
                them directly to your course curriculum.
              </p>
              <p className="text-muted-foreground leading-relaxed">
                Then every assessment, every study plan, every practice
                question that gets generated traces back to the source chunks
                that built it. No more wondering whether the AI is teaching
                what you taught.
              </p>
            </div>
            <div className="rounded-2xl border border-border/60 bg-background p-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-4">
                What MasterAlp extracts from one upload
              </p>
              <ul className="space-y-3">
                {[
                  "Topics + sub-topics with importance scoring",
                  "Concepts with definitions and category tags",
                  "Formulas, facts, and key data",
                  "Likely testable claims",
                  "Difficulty and cognitive level assessment",
                  "Learning objectives a student should achieve",
                  "Recommended uses (foundational / review / remediation / etc.)",
                  "Prerequisite topics needed to understand it",
                  "Module / chapter detection",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm">
                    <CheckCircle2 className="h-4 w-4 text-success mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Full benefit list */}
      <section className="border-t border-border/60">
        <div className="max-w-4xl mx-auto px-6 py-20">
          <h2 className="text-2xl font-bold tracking-tight mb-8 text-center">
            What you get with every MasterAlp course
          </h2>
          <div className="grid md:grid-cols-2 gap-x-8 gap-y-3">
            {QUOTE_BENEFITS.map((b) => (
              <div key={b} className="flex items-start gap-2.5 text-sm">
                <CheckCircle2 className="h-4 w-4 text-success mt-0.5 shrink-0" />
                <span>{b}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-20 text-center">
          <h2 className="text-3xl font-bold tracking-tight mb-4">
            Try MasterAlp with your next assessment
          </h2>
          <p className="text-muted-foreground mb-8 max-w-lg mx-auto">
            Set up a course in minutes. No credit card. No commitment. Just
            see what your students&rsquo; confidence patterns reveal.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-4">
            <Link
              href="/register"
              className={cn(buttonVariants({ size: "lg" }), "h-12 px-8")}
            >
              Start free <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
            <Link
              href="/contact"
              className={cn(
                buttonVariants({ size: "lg", variant: "outline" }),
                "h-12 px-8",
              )}
            >
              Talk to sales
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
