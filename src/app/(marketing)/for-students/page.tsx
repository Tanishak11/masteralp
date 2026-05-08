import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import {
  ArrowRight,
  BookOpen,
  Target,
  TrendingUp,
  Sparkles,
  Quote,
} from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "For Students — MasterAlp",
  description:
    "Personalized study plans, adaptive practice, and real progress — every step of the way.",
};

const FEATURES = [
  {
    icon: BookOpen,
    title: "Personalized Study Plans",
    body: "Built for the perfect plan for you, based on your goals and progress.",
  },
  {
    icon: Target,
    title: "Adaptive Practice",
    body: "Practice what you need, skip what you know.",
  },
  {
    icon: TrendingUp,
    title: "Track Your Progress",
    body: "See your mastery and confidence grow over time.",
  },
  {
    icon: Sparkles,
    title: "Stay Motivated",
    body: "Milestones, streaks, and insights that keep you going.",
  },
];

export default function ForStudentsPage() {
  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-teal-50/40 via-background to-background dark:from-teal-950/20" />
        <div className="max-w-7xl mx-auto px-6 pt-20 pb-16 grid lg:grid-cols-[1.1fr_1fr] gap-12 items-center">
          <div>
            <p className="text-sm font-semibold text-primary mb-4">
              Built for ambitious learners.
            </p>
            <h1 className="text-4xl md:text-5xl lg:text-[54px] font-bold tracking-tight leading-[1.05] mb-6 text-balance">
              Your goals.
              <br />
              Your plan.{" "}
              <span className="text-primary">Your mastery.</span>
            </h1>
            <p className="text-lg text-muted-foreground mb-8 max-w-xl leading-relaxed">
              Personalized study plans, adaptive practice, and real progress —
              every step of the way.
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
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

          <StudyPlanMock />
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
              &ldquo;Atlas told me I was confidently wrong on three problems
              before the midterm. I would never have gone back to those on my
              own.&rdquo;
            </blockquote>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-gradient-to-br from-teal-400 to-blue-500 flex items-center justify-center text-white font-semibold text-sm">
                BU
              </div>
              <div>
                <p className="text-sm font-semibold">BUS 284 student, SJSU</p>
                <p className="text-xs text-muted-foreground">
                  Quote shared with permission from a current pilot user.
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
            Start mastering what matters.
          </h2>
          <p className="text-muted-foreground mb-8 max-w-lg mx-auto">
            Join thousands of students learning with confidence.
          </p>
          <Link
            href="/register"
            className={cn(
              buttonVariants({ size: "lg" }),
              "brand-gradient h-12 px-8 border-0 shadow-lg shadow-teal-500/20",
            )}
          >
            Get Started Free <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </div>
      </section>
    </>
  );
}

function StudyPlanMock() {
  return (
    <div className="relative isometric-blob">
      <div className="relative rounded-2xl border border-border bg-card shadow-xl shadow-teal-500/10 p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-bold">My Study Plan</p>
            <p className="text-xs text-muted-foreground">This Week</p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary text-[10px] font-semibold px-2 py-0.5">
            72% on track
          </span>
        </div>

        <div className="rounded-xl border border-border/60 bg-muted/30 p-4">
          <p className="text-xs font-semibold mb-2">Week Progress</p>
          <div className="h-2 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-teal-400 to-blue-500"
              style={{ width: "72%" }}
            />
          </div>
        </div>

        <div className="space-y-2">
          <PlanRow
            title="Thermodynamics"
            subtitle="Practice 20 questions"
            percent={80}
          />
          <PlanRow
            title="Kinetics"
            subtitle="Review 15 questions"
            percent={60}
          />
          <PlanRow
            title="Equilibrium"
            subtitle="Practice 16 questions"
            percent={60}
          />
        </div>

        <div className="flex gap-2">
          <button
            className={cn(
              buttonVariants({ size: "sm" }),
              "flex-1 brand-gradient border-0 shadow-md shadow-teal-500/20",
            )}
          >
            Start session
          </button>
          <button
            className={cn(
              buttonVariants({ size: "sm", variant: "outline" }),
              "flex-1",
            )}
          >
            Explore
          </button>
        </div>
      </div>
    </div>
  );
}

function PlanRow({
  title,
  subtitle,
  percent,
}: {
  title: string;
  subtitle: string;
  percent: number;
}) {
  return (
    <div className="rounded-xl border border-border/60 bg-background p-3 flex items-center gap-3">
      <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-teal-400/20 to-blue-500/20 flex items-center justify-center shrink-0">
        <BookOpen className="h-4 w-4 text-primary" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold truncate">{title}</p>
        <p className="text-[11px] text-muted-foreground truncate">{subtitle}</p>
      </div>
      <div className="text-right shrink-0">
        <span className="text-xs font-bold tabular-nums">{percent}%</span>
      </div>
    </div>
  );
}
