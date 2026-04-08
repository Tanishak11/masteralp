import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import {
  GraduationCap,
  ArrowRight,
  BarChart3,
  RefreshCcw,
  Brain,
  Shield,
  Sparkles,
  Users,
  CheckCircle2,
  Target,
  Network,
  Layers,
} from "lucide-react";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/60 sticky top-0 z-50 bg-background/80 backdrop-blur-lg">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-xl bg-primary flex items-center justify-center">
              <GraduationCap className="h-4 w-4 text-primary-foreground" />
            </div>
            <span className="text-lg font-semibold tracking-tight">Atlas</span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className={cn(buttonVariants({ variant: "ghost" }))}
            >
              Sign in
            </Link>
            <Link href="/register" className={cn(buttonVariants())}>
              Get started
            </Link>
          </div>
        </div>
      </header>

      <section className="max-w-6xl mx-auto px-6 pt-24 pb-20">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-muted/50 px-3 py-1 text-sm text-muted-foreground mb-6">
            <Sparkles className="h-3.5 w-3.5" />
            AI-powered adaptive learning for higher education
          </div>
          <h1 className="text-5xl font-bold tracking-tight leading-[1.1] mb-6">
            Turn every assessment into
            <br />
            <span className="text-muted-foreground/60">
              a learning opportunity.
            </span>
          </h1>
          <p className="text-xl text-muted-foreground mb-8 max-w-2xl leading-relaxed">
            Atlas diagnoses learning gaps, delivers personalized remediation, and
            enables structured score recovery — powered by AI, controlled by
            professors.
          </p>
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <Link
              href="/register"
              className={cn(buttonVariants({ size: "lg" }), "h-12 px-8")}
            >
              Start free <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className={cn(
                buttonVariants({ size: "lg", variant: "outline" }),
                "h-12 px-8"
              )}
            >
              Sign in
            </Link>
          </div>
        </div>
      </section>

      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-20">
          <div className="text-center mb-12">
            <h2 className="text-2xl font-bold tracking-tight mb-3">
              Built for how learning actually works
            </h2>
            <p className="text-muted-foreground max-w-xl mx-auto">
              Confidence-based assessments reveal not just what students got
              wrong, but why — enabling targeted, effective intervention.
            </p>
          </div>
          <div className="grid md:grid-cols-3 gap-8">
            <div className="space-y-3 p-6 rounded-xl border border-border/60 bg-background">
              <div className="h-10 w-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
                <Brain className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              </div>
              <h3 className="text-lg font-semibold">AI-Powered Diagnostics</h3>
              <p className="text-muted-foreground leading-relaxed text-sm">
                Pinpoint exactly where students struggle by topic, concept, and
                learning objective — not just what they got wrong.
              </p>
            </div>
            <div className="space-y-3 p-6 rounded-xl border border-border/60 bg-background">
              <div className="h-10 w-10 rounded-lg bg-emerald-500/10 flex items-center justify-center">
                <RefreshCcw className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <h3 className="text-lg font-semibold">Structured Retakes</h3>
              <p className="text-muted-foreground leading-relaxed text-sm">
                Generate comparable retake assessments from question banks or AI,
                with professor-controlled recovery policies.
              </p>
            </div>
            <div className="space-y-3 p-6 rounded-xl border border-border/60 bg-background">
              <div className="h-10 w-10 rounded-lg bg-amber-500/10 flex items-center justify-center">
                <BarChart3 className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              </div>
              <h3 className="text-lg font-semibold">Deep Insights</h3>
              <p className="text-muted-foreground leading-relaxed text-sm">
                See class-wide weak topics, student mastery profiles, and
                remediation effectiveness — all in one dashboard.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-border/60">
        <div className="max-w-6xl mx-auto px-6 py-20">
          <div className="grid md:grid-cols-2 gap-16 items-center">
            <div>
              <h2 className="text-2xl font-bold tracking-tight mb-4">
                For professors who care about outcomes
              </h2>
              <p className="text-muted-foreground mb-6 leading-relaxed">
                Atlas gives you the analytics to identify struggling students
                early, the tools to intervene effectively, and the evidence to
                prove your teaching works.
              </p>
              <ul className="space-y-3">
                {[
                  "Misconception detection across your entire class",
                  "Early warning system for at-risk students",
                  "AI-generated course performance summaries",
                  "One-click intervention messaging",
                  "Export grades and reports as CSV",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h2 className="text-2xl font-bold tracking-tight mb-4">
                For students who want to improve
              </h2>
              <p className="text-muted-foreground mb-6 leading-relaxed">
                Personalized study plans that adapt to your strengths and
                weaknesses. Gamified missions, practice drills, and streak-based
                motivation keep you engaged.
              </p>
              <ul className="space-y-3">
                {[
                  "Personalized study plans generated per assessment",
                  "AI-powered concept explanations on demand",
                  "Practice questions matched to your weak areas",
                  "Streak tracking and weekly progress summaries",
                  "Class leaderboard with privacy-first anonymization",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm">
                    <CheckCircle2 className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Differentiators — what makes Atlas different from a typical LMS */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-20">
          <div className="text-center mb-12">
            <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-background px-3 py-1 text-sm text-muted-foreground mb-4">
              <Sparkles className="h-3.5 w-3.5" />
              How Atlas is different
            </div>
            <h2 className="text-3xl font-bold tracking-tight mb-3">
              An adaptive learning engine,
              <br />
              not another file bucket.
            </h2>
            <p className="text-muted-foreground max-w-xl mx-auto">
              Atlas turns assessments and uploaded materials into a living
              knowledge graph that drives every recommendation, every
              practice question, and every study plan.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {/* Confidence-aware */}
            <div className="rounded-xl border border-border/60 bg-background p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                  <Target className="h-5 w-5 text-primary" />
                </div>
                <h3 className="text-lg font-semibold">Confidence-aware grading</h3>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Every answer carries a confidence rating. Atlas detects when a
                student is overconfident and wrong (a misconception) vs.
                underconfident and right (knowledge that needs trust). The
                system surfaces the difference — and coaches the student in
                real time after each response.
              </p>
            </div>

            {/* Misconception taxonomy */}
            <div className="rounded-xl border border-border/60 bg-background p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="h-10 w-10 rounded-lg bg-warning/10 flex items-center justify-center">
                  <Brain className="h-5 w-5 text-warning" />
                </div>
                <h3 className="text-lg font-semibold">Misconception taxonomy</h3>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Wrong answers are classified — conceptual, procedural,
                computational, careless, prerequisite gap. The next practice
                question targets the actual mistake type, not just the topic.
                Generic remediation is replaced with surgical correction.
              </p>
            </div>

            {/* Materials knowledge graph */}
            <div className="rounded-xl border border-border/60 bg-background p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="h-10 w-10 rounded-lg bg-info/10 flex items-center justify-center">
                  <Network className="h-5 w-5 text-info" />
                </div>
                <h3 className="text-lg font-semibold">
                  Materials become a knowledge graph
                </h3>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Upload a PDF, slide deck, or notes — Atlas extracts topics,
                concepts, formulas, and learning objectives, then wires them
                into your course curriculum. Every assessment can trace back
                to the source chunks that built it.
              </p>
            </div>

            {/* Adaptive plan */}
            <div className="rounded-xl border border-border/60 bg-background p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="h-10 w-10 rounded-lg bg-success/10 flex items-center justify-center">
                  <Layers className="h-5 w-5 text-success" />
                </div>
                <h3 className="text-lg font-semibold">
                  Plans that adapt to the student
                </h3>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Study plans regenerate after every assessment, mission, and
                mastery shift. Recency decay down-weights stale recommendations.
                Calibration drift triggers personalized recalibration drills.
                The plan is never out of date.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-16">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            <div>
              <div className="flex items-center justify-center gap-2 mb-1">
                <Shield className="h-4 w-4 text-muted-foreground" />
              </div>
              <p className="text-2xl font-bold">FERPA</p>
              <p className="text-xs text-muted-foreground">
                Compliant by design
              </p>
            </div>
            <div>
              <div className="flex items-center justify-center gap-2 mb-1">
                <Users className="h-4 w-4 text-muted-foreground" />
              </div>
              <p className="text-2xl font-bold">Multi-tenant</p>
              <p className="text-xs text-muted-foreground">
                Built for institutions
              </p>
            </div>
            <div>
              <div className="flex items-center justify-center gap-2 mb-1">
                <Sparkles className="h-4 w-4 text-muted-foreground" />
              </div>
              <p className="text-2xl font-bold">AI-ready</p>
              <p className="text-xs text-muted-foreground">
                OpenAI or template-based
              </p>
            </div>
            <div>
              <div className="flex items-center justify-center gap-2 mb-1">
                <BarChart3 className="h-4 w-4 text-muted-foreground" />
              </div>
              <p className="text-2xl font-bold">Real-time</p>
              <p className="text-xs text-muted-foreground">
                Analytics that update instantly
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-border/60">
        <div className="max-w-6xl mx-auto px-6 py-20 text-center">
          <h2 className="text-3xl font-bold tracking-tight mb-4">
            Ready to transform assessment outcomes?
          </h2>
          <p className="text-muted-foreground mb-8 max-w-lg mx-auto">
            Set up your first course in minutes. No credit card required.
          </p>
          <div className="flex justify-center gap-4">
            <Link
              href="/register"
              className={cn(buttonVariants({ size: "lg" }), "h-12 px-8")}
            >
              Get started free <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-border/60 bg-muted/20">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="h-6 w-6 rounded-lg bg-primary flex items-center justify-center">
              <GraduationCap className="h-3 w-3 text-primary-foreground" />
            </div>
            <span className="text-sm font-medium">Atlas</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Assessment recovery and adaptive learning for higher education.
          </p>
        </div>
      </footer>
    </div>
  );
}
