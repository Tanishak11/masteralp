import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import {
  ArrowRight,
  BarChart3,
  Target,
  ClipboardList,
  Layers,
  Quote,
} from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "For Professors — MasterAlp",
  description:
    "Real-time analytics, targeted interventions, and the tools to help every student succeed.",
};

const FEATURES = [
  {
    icon: BarChart3,
    title: "Real-Time Analytics",
    body: "Track class performance, mastery, and engagement at a glance.",
  },
  {
    icon: Target,
    title: "Targeted Interventions",
    body: "Identify at-risk students and intervene with data-driven nudges.",
  },
  {
    icon: ClipboardList,
    title: "Assessment Builder",
    body: "Create adaptive assessments aligned to your learning goals.",
  },
  {
    icon: Layers,
    title: "Course Management",
    body: "Organize content, assignments, and due dates effortlessly.",
  },
];

export default function ForProfessorsPage() {
  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-teal-50/40 via-background to-background dark:from-teal-950/20" />
        <div className="max-w-7xl mx-auto px-6 pt-20 pb-16 grid lg:grid-cols-[1.1fr_1fr] gap-12 items-center">
          <div>
            <p className="text-sm font-semibold text-primary mb-4">
              Built for educators.
            </p>
            <h1 className="text-4xl md:text-5xl lg:text-[54px] font-bold tracking-tight leading-[1.05] mb-6 text-balance">
              Teach smarter.
              <br />
              Take action.{" "}
              <span className="text-primary">Improve outcomes.</span>
            </h1>
            <p className="text-lg text-muted-foreground mb-8 max-w-xl leading-relaxed">
              MasterAlp gives professors real-time insights and tools to support
              every learner.
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <Link
                href="/contact"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "brand-gradient h-12 px-8 border-0 shadow-lg shadow-teal-500/20",
                )}
              >
                Request a Demo <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
              <Link
                href="/features"
                className={cn(
                  buttonVariants({ size: "lg", variant: "outline" }),
                  "h-12 px-8",
                )}
              >
                Explore Features
              </Link>
            </div>
          </div>

          <CourseOverviewMock />
        </div>
      </section>

      {/* FEATURE ROW */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-7xl mx-auto px-6 py-20">
          <div className="grid md:grid-cols-2 gap-6">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="rounded-2xl border border-border/60 bg-card p-6 flex items-start gap-4 hover:shadow-lg hover:shadow-teal-500/10 hover:-translate-y-0.5 transition-all"
              >
                <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-teal-400/20 to-blue-500/20 flex items-center justify-center shrink-0">
                  <f.icon className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <p className="text-base font-semibold mb-1">{f.title}</p>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {f.body}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* TESTIMONIAL */}
      <section className="border-t border-border/60">
        <div className="max-w-5xl mx-auto px-6 py-20">
          <div className="rounded-2xl border border-border/60 bg-card p-8 md:p-10 relative">
            <Quote className="absolute -top-4 left-8 h-8 w-8 text-primary bg-background px-1" />
            <blockquote className="text-xl md:text-2xl font-medium tracking-tight leading-relaxed text-balance mb-6">
              &ldquo;I can finally see which misconceptions are spreading
              through my class — and intervene before they calcify.&rdquo;
            </blockquote>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-gradient-to-br from-teal-400 to-blue-500 flex items-center justify-center text-white font-semibold text-sm">
                AP
              </div>
              <div>
                <p className="text-sm font-semibold">Dr. Anjali Paravastu</p>
                <p className="text-xs text-muted-foreground">
                  Computer Science, SJSU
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
            Transform how your class learns.
          </h2>
          <p className="text-muted-foreground mb-8 max-w-lg mx-auto">
            Set up your first course in minutes. Cancel anytime.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-3">
            <Link
              href="/register"
              className={cn(
                buttonVariants({ size: "lg" }),
                "brand-gradient h-12 px-8 border-0 shadow-lg shadow-teal-500/20",
              )}
            >
              Get Started <ArrowRight className="ml-2 h-4 w-4" />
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

function CourseOverviewMock() {
  return (
    <div className="relative isometric-blob">
      <div className="relative rounded-2xl border border-border bg-card shadow-xl shadow-teal-500/10 p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-bold">Course Overview</p>
            <p className="text-xs text-muted-foreground">
              CS 47 · Week of Apr 20
            </p>
          </div>
          <BarChart3 className="h-5 w-5 text-primary" />
        </div>

        <div className="grid grid-cols-4 gap-3">
          <StatBlock value="142" label="Total Students" tone="muted" />
          <StatBlock value="18" label="At Risk" tone="danger" />
          <StatBlock value="76%" label="Mastery Avg" tone="success" />
          <StatBlock value="82%" label="Engagement" tone="primary" />
        </div>

        <div className="rounded-xl border border-border/60 bg-muted/30 p-4">
          <p className="text-xs font-semibold mb-2">Mastery Over Time</p>
          <div className="h-28 relative">
            <svg
              viewBox="0 0 260 100"
              className="w-full h-full"
              preserveAspectRatio="none"
            >
              <defs>
                <linearGradient id="cp1" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#17A2B8" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#17A2B8" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d="M0 72 L30 65 L60 58 L90 52 L120 42 L150 34 L180 28 L210 22 L240 18 L260 14 L260 100 L0 100 Z"
                fill="url(#cp1)"
              />
              <path
                d="M0 72 L30 65 L60 58 L90 52 L120 42 L150 34 L180 28 L210 22 L240 18 L260 14"
                fill="none"
                stroke="#17A2B8"
                strokeWidth="2"
              />
              <path
                d="M0 85 L30 82 L60 78 L90 70 L120 66 L150 62 L180 55 L210 48 L240 40 L260 36"
                fill="none"
                stroke="#0047AB"
                strokeWidth="2"
                strokeDasharray="3 3"
              />
            </svg>
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold mb-2">Students Needing Attention</p>
          <div className="space-y-2">
            <AttentionRow name="Maya Johnson" score="62%" level="High" />
            <AttentionRow name="Ethan Park" score="58%" level="High" />
            <AttentionRow name="Sofia Martinez" score="54%" level="High" />
          </div>
        </div>
      </div>
    </div>
  );
}

function StatBlock({
  value,
  label,
  tone,
}: {
  value: string;
  label: string;
  tone: "muted" | "danger" | "success" | "primary";
}) {
  const toneClass = {
    muted: "text-foreground",
    danger: "text-destructive",
    success: "text-green-600 dark:text-green-400",
    primary: "text-primary",
  }[tone];
  return (
    <div className="rounded-xl border border-border/60 bg-background p-3 text-center">
      <p className={cn("text-lg font-bold tabular-nums", toneClass)}>{value}</p>
      <p className="text-[9px] text-muted-foreground leading-tight mt-0.5">
        {label}
      </p>
    </div>
  );
}

function AttentionRow({
  name,
  score,
  level,
}: {
  name: string;
  score: string;
  level: string;
}) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-border/60 bg-background px-3 py-2 text-sm">
      <div className="flex items-center gap-2 min-w-0">
        <div className="h-6 w-6 rounded-full bg-muted flex items-center justify-center text-[10px] font-semibold shrink-0">
          {name
            .split(" ")
            .map((n) => n[0])
            .join("")}
        </div>
        <span className="text-xs truncate">{name}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-xs font-semibold tabular-nums">{score}</span>
        <span className="text-[10px] rounded-full bg-destructive/10 text-destructive px-2 py-0.5 font-semibold">
          {level}
        </span>
      </div>
    </div>
  );
}

