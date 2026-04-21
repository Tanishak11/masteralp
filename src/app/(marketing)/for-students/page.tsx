import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import {
  ArrowRight,
  Sparkles,
  Brain,
  Target,
  TrendingUp,
  BookOpen,
  CheckCircle2,
  Zap,
} from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "For students — MasterAlp",
  description:
    "MasterAlp builds you a personalized study plan that adapts after every assessment, explains why you're struggling, and shows real proof that you're improving.",
};

const HOW_IT_HELPS = [
  {
    icon: Brain,
    title: "It actually figures out why you got something wrong",
    body: "Most platforms tell you the answer. MasterAlp tells you whether you made a careless slip, missed a foundational concept, or confused two ideas — so the next thing you study targets the real mistake.",
  },
  {
    icon: Target,
    title: "Your study plan rebuilds itself after every assessment",
    body: "Take a quiz → MasterAlp updates your weak topics, recalculates your readiness, and rewrites your plan in the background. You always see what to study now, not what to study based on last month's data.",
  },
  {
    icon: TrendingUp,
    title: "You can see the difference your effort makes",
    body: "Mastery progress, calibration trends, momentum charts, recent wins. Real evidence that what you're doing is working — not just badges and streaks for the sake of streaks.",
  },
  {
    icon: Zap,
    title: "Got 5 minutes? MasterAlp knows what to do with it",
    body: "Quick wins for short study windows, deep practice tests for exam prep, AI mini-lessons when you hit a wall. Whatever amount of time you have, the right thing is one click away.",
  },
];

const FEATURES_LIST = [
  "Personalized study plan tailored to your weak topics",
  "Inline calibration coaching after every practice answer",
  "AI explanations for any concept, on demand",
  "Practice questions targeting your specific mistake patterns",
  "Recent wins and momentum tracking",
  "Streak tracking with privacy-first leaderboards",
  "Quick study options for limited time windows",
  "Boss rounds for retake preparation",
  "Mobile-friendly — study anywhere",
  "Free forever for students",
];

export default function ForStudentsPage() {
  return (
    <>
      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-20 pb-16">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-muted/50 px-3 py-1 text-sm text-muted-foreground mb-6">
            <Sparkles className="h-3.5 w-3.5" />
            For students who want to improve
          </div>
          <h1 className="text-5xl font-bold tracking-tight leading-[1.1] mb-6">
            Study smarter,
            <br />
            <span className="text-muted-foreground/60">not just longer.</span>
          </h1>
          <p className="text-xl text-muted-foreground mb-8 max-w-2xl leading-relaxed">
            MasterAlp builds you a personalized study plan that adapts after every
            assessment, explains why you&rsquo;re struggling, and shows real
            proof that you&rsquo;re improving.
          </p>
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <Link
              href="/register"
              className={cn(buttonVariants({ size: "lg" }), "h-12 px-8")}
            >
              Sign up free <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
            <Link
              href="/features"
              className={cn(
                buttonVariants({ size: "lg", variant: "outline" }),
                "h-12 px-8",
              )}
            >
              See features
            </Link>
          </div>
        </div>
      </section>

      {/* How it helps */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-20">
          <div className="text-center mb-12">
            <h2 className="text-2xl font-bold tracking-tight mb-3">
              Built for how you actually learn
            </h2>
            <p className="text-muted-foreground max-w-xl mx-auto">
              Studying isn&rsquo;t about doing more. It&rsquo;s about doing the
              right thing at the right time. MasterAlp figures out what that is.
            </p>
          </div>
          <div className="grid md:grid-cols-2 gap-6">
            {HOW_IT_HELPS.map((h) => {
              const Icon = h.icon;
              return (
                <div
                  key={h.title}
                  className="rounded-xl border border-border/60 bg-background p-6"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                      <Icon className="h-5 w-5 text-primary" />
                    </div>
                    <h3 className="text-base font-semibold">{h.title}</h3>
                  </div>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {h.body}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* What you get */}
      <section className="border-t border-border/60">
        <div className="max-w-4xl mx-auto px-6 py-20">
          <div className="text-center mb-12">
            <div className="h-12 w-12 rounded-xl bg-info/10 flex items-center justify-center mx-auto mb-5">
              <BookOpen className="h-6 w-6 text-info" />
            </div>
            <h2 className="text-2xl font-bold tracking-tight mb-3">
              Everything MasterAlp gives you
            </h2>
            <p className="text-muted-foreground max-w-xl mx-auto">
              $20/month, cancel anytime. No hidden tiers, no locked features —
              every subscriber gets the whole platform.
            </p>
          </div>
          <div className="grid md:grid-cols-2 gap-x-8 gap-y-3">
            {FEATURES_LIST.map((f) => (
              <div key={f} className="flex items-start gap-2.5 text-sm">
                <CheckCircle2 className="h-4 w-4 text-success mt-0.5 shrink-0" />
                <span>{f}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-20 text-center">
          <h2 className="text-3xl font-bold tracking-tight mb-4">
            Your next quiz can be different
          </h2>
          <p className="text-muted-foreground mb-8 max-w-lg mx-auto">
            Sign up free and join your class with the join code your professor
            shared. You&rsquo;ll be on the new study plan in under a minute.
          </p>
          <Link
            href="/register"
            className={cn(buttonVariants({ size: "lg" }), "h-12 px-8")}
          >
            Sign up free <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </div>
      </section>
    </>
  );
}
