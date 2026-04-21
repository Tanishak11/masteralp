import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import {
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
    <>
      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-24 pb-20">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-muted/50 px-3 py-1 text-sm text-muted-foreground mb-6">
            <Sparkles className="h-3.5 w-3.5" />
            AI-powered adaptive learning for higher education
          </div>
          <h1 className="text-5xl font-bold tracking-tight leading-[1.1] mb-6">
            Turn every assessment into
            <br />
            <span className="text-muted-foreground/60">a learning opportunity.</span>
          </h1>
          <p className="text-xl text-muted-foreground mb-8 max-w-2xl leading-relaxed">
            MasterAlp diagnoses learning gaps, delivers personalized remediation, and
            enables structured score recovery — powered by AI, controlled by
            professors.
          </p>
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <Link
              href="/register"
              className={cn(buttonVariants({ size: "lg" }), "brand-gradient h-12 px-8 shadow-lg shadow-teal-500/20 hover:shadow-teal-500/30 border-0")}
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
              Book a demo
            </Link>
          </div>
        </div>
      </section>

      {/* Built for how learning works */}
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
          <div className="grid md:grid-cols-3 gap-6">
            <FeatureBlock
              icon={Brain}
              tone="info"
              title="AI-powered diagnostics"
              body="Pinpoint exactly where students struggle by topic, concept, and learning objective — not just what they got wrong."
            />
            <FeatureBlock
              icon={RefreshCcw}
              tone="success"
              title="Structured retakes"
              body="Generate comparable retake assessments from question banks or AI, with professor-controlled recovery policies."
            />
            <FeatureBlock
              icon={BarChart3}
              tone="warning"
              title="Deep insights"
              body="See class-wide weak topics, student mastery profiles, and remediation effectiveness — all in one dashboard."
            />
          </div>
        </div>
      </section>

      {/* Audience split */}
      <section className="border-t border-border/60">
        <div className="max-w-6xl mx-auto px-6 py-20">
          <div className="grid md:grid-cols-2 gap-16 items-center">
            <div>
              <h2 className="text-2xl font-bold tracking-tight mb-4">
                For professors who care about outcomes
              </h2>
              <p className="text-muted-foreground mb-6 leading-relaxed">
                MasterAlp gives you the analytics to identify struggling students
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
                    <CheckCircle2 className="h-4 w-4 text-success mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <Link
                href="/for-professors"
                className="mt-6 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Learn more <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div>
              <h2 className="text-2xl font-bold tracking-tight mb-4">
                For students who want to improve
              </h2>
              <p className="text-muted-foreground mb-6 leading-relaxed">
                Personalized study plans that adapt to your strengths and
                weaknesses. AI explanations, adaptive practice, and momentum
                tracking keep you focused on what matters.
              </p>
              <ul className="space-y-3">
                {[
                  "Personalized study plans generated per assessment",
                  "AI-powered concept explanations on demand",
                  "Practice questions matched to your weak areas",
                  "Calibration coaching after every response",
                  "Class leaderboard with privacy-first anonymization",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm">
                    <CheckCircle2 className="h-4 w-4 text-info mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <Link
                href="/for-students"
                className="mt-6 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Learn more <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Differentiators */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-20">
          <div className="text-center mb-12">
            <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-background px-3 py-1 text-sm text-muted-foreground mb-4">
              <Sparkles className="h-3.5 w-3.5" />
              How MasterAlp is different
            </div>
            <h2 className="text-3xl font-bold tracking-tight mb-3">
              An adaptive learning engine,
              <br />
              not another file bucket.
            </h2>
            <p className="text-muted-foreground max-w-xl mx-auto">
              MasterAlp turns assessments and uploaded materials into a living
              knowledge graph that drives every recommendation, every practice
              question, and every study plan.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <DifferentiatorCard
              icon={Target}
              tone="primary"
              title="Confidence-aware grading"
              body="Every answer carries a confidence rating. MasterAlp detects when a student is overconfident and wrong (a misconception) vs. underconfident and right (knowledge that needs trust). The system surfaces the difference — and coaches the student in real time after each response."
            />
            <DifferentiatorCard
              icon={Brain}
              tone="warning"
              title="Misconception taxonomy"
              body="Wrong answers are classified — conceptual, procedural, computational, careless, prerequisite gap. The next practice question targets the actual mistake type, not just the topic. Generic remediation is replaced with surgical correction."
            />
            <DifferentiatorCard
              icon={Network}
              tone="info"
              title="Materials become a knowledge graph"
              body="Upload a PDF, slide deck, or notes — MasterAlp extracts topics, concepts, formulas, and learning objectives, then wires them into your course curriculum. Every assessment can trace back to the source chunks that built it."
            />
            <DifferentiatorCard
              icon={Layers}
              tone="success"
              title="Plans that adapt to the student"
              body="Study plans regenerate after every assessment, mission, and mastery shift. Recency decay down-weights stale recommendations. Calibration drift triggers personalized recalibration drills. The plan is never out of date."
            />
          </div>

          <div className="text-center mt-10">
            <Link
              href="/features"
              className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
            >
              Explore all features
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Trust strip */}
      <section className="border-t border-border/60">
        <div className="max-w-6xl mx-auto px-6 py-16">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            <TrustStat icon={Shield} value="FERPA" label="Compliant by design" />
            <TrustStat icon={Users} value="Multi-tenant" label="Built for institutions" />
            <TrustStat icon={Sparkles} value="AI-ready" label="OpenAI or template-based" />
            <TrustStat icon={BarChart3} value="Real-time" label="Analytics that update instantly" />
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-24 text-center">
          <h2 className="text-3xl font-bold tracking-tight mb-4">
            Ready to transform assessment outcomes?
          </h2>
          <p className="text-muted-foreground mb-8 max-w-lg mx-auto">
            Set up your first course in minutes. No credit card required.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-4">
            <Link
              href="/register"
              className={cn(buttonVariants({ size: "lg" }), "h-12 px-8")}
            >
              Get started free <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
            <Link
              href="/contact"
              className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-12 px-8")}
            >
              Talk to sales
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

// ── Reusable blocks ────────────────────────────────────────────────────────

function FeatureBlock({
  icon: Icon,
  tone,
  title,
  body,
}: {
  icon: typeof Brain;
  tone: "info" | "success" | "warning" | "primary";
  title: string;
  body: string;
}) {
  const toneClass = {
    info: { bg: "bg-info/10", text: "text-info" },
    success: { bg: "bg-success/10", text: "text-success" },
    warning: { bg: "bg-warning/10", text: "text-warning" },
    primary: { bg: "bg-primary/10", text: "text-primary" },
  }[tone];
  return (
    <div className="space-y-3 p-6 rounded-xl border border-border/60 bg-background">
      <div className={`h-10 w-10 rounded-lg ${toneClass.bg} flex items-center justify-center`}>
        <Icon className={`h-5 w-5 ${toneClass.text}`} />
      </div>
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="text-muted-foreground leading-relaxed text-sm">{body}</p>
    </div>
  );
}

function DifferentiatorCard({
  icon: Icon,
  tone,
  title,
  body,
}: {
  icon: typeof Brain;
  tone: "primary" | "warning" | "info" | "success";
  title: string;
  body: string;
}) {
  const toneClass = {
    primary: { bg: "bg-primary/10", text: "text-primary" },
    warning: { bg: "bg-warning/10", text: "text-warning" },
    info: { bg: "bg-info/10", text: "text-info" },
    success: { bg: "bg-success/10", text: "text-success" },
  }[tone];
  return (
    <div className="rounded-xl border border-border/60 bg-background p-6">
      <div className="flex items-center gap-3 mb-4">
        <div className={`h-10 w-10 rounded-lg ${toneClass.bg} flex items-center justify-center`}>
          <Icon className={`h-5 w-5 ${toneClass.text}`} />
        </div>
        <h3 className="text-lg font-semibold">{title}</h3>
      </div>
      <p className="text-sm text-muted-foreground leading-relaxed">{body}</p>
    </div>
  );
}

function TrustStat({
  icon: Icon,
  value,
  label,
}: {
  icon: typeof Shield;
  value: string;
  label: string;
}) {
  return (
    <div>
      <div className="flex items-center justify-center gap-2 mb-1">
        <Icon className="h-4 w-4 text-muted-foreground" />
      </div>
      <p className="text-2xl font-bold">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
