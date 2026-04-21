import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import {
  ArrowRight,
  Brain,
  Target,
  Network,
  Layers,
  BookOpen,
  Sparkles,
  Users,
  BarChart3,
  Shield,
  RefreshCcw,
  ClipboardList,
  Lightbulb,
  AlertTriangle,
  GraduationCap,
} from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Features — MasterAlp",
  description:
    "Explore MasterAlp's adaptive learning engine: confidence-aware grading, misconception taxonomy, materials knowledge graph, and adaptive plans.",
};

const FLAGSHIP_FEATURES = [
  {
    id: "confidence",
    icon: Target,
    tone: "primary" as const,
    title: "Confidence-aware grading",
    summary:
      "Every answer carries a confidence rating. MasterAlp separates careless slips from real misconceptions and coaches the student in real time after each response.",
    bullets: [
      "Five-level confidence input on every assessment question",
      "Automatic detection of overconfident-and-wrong vs. underconfident-and-right",
      "Inline calibration feedback panel after each practice response",
      "Recent calibration trend tracking (improving / declining / stable)",
      "Lifetime calibration score per course, per student",
    ],
  },
  {
    id: "misconceptions",
    icon: Brain,
    tone: "warning" as const,
    title: "Misconception taxonomy",
    summary:
      "Wrong answers are auto-classified by error type. The next practice question targets the actual mistake — not just the topic.",
    bullets: [
      "Seven-category taxonomy: conceptual, procedural, computational, careless, terminology, prerequisite gap, uncategorised",
      "Heuristic classifier runs on every wrong response — no AI cost per request",
      "Pluggable AI labeller can replace heuristics for higher fidelity",
      "Dominant pattern detection (frequency × recency)",
      "AI question generation prompt receives error patterns and dedicates 30% of new questions to corrective practice",
    ],
  },
  {
    id: "materials",
    icon: Network,
    tone: "info" as const,
    title: "Materials knowledge graph",
    summary:
      "Upload PDFs, slides, or notes — MasterAlp extracts structured intelligence and wires it into your course curriculum with full provenance.",
    bullets: [
      "PDF, DOCX, TXT, Markdown extraction",
      "Section-aware semantic chunking",
      "AI extraction of topics, concepts, formulas, learning objectives, recommended uses",
      "Auto-linking to course Topic / Concept tables with EXACT / FUZZY / MANUAL provenance",
      "One-click manual relink UI for unlinked items",
      "Bidirectional Question ↔ Material ↔ Assessment ↔ StudyPlan traceability",
      "Material usage view: 'this material powers N assessments and M study plans'",
    ],
  },
  {
    id: "adaptive",
    icon: Layers,
    tone: "success" as const,
    title: "Plans that adapt to the student",
    summary:
      "Study plans regenerate after every assessment, mission, and mastery shift. The plan is never out of date.",
    bullets: [
      "Automatic stale-marker on assessment grading and mission completion",
      "Background regeneration with student-facing 'plan refreshing' banner",
      "Recency decay in mission ranking (60+ day signals down-weighted to 0.65×)",
      "5-section narrative layout: hero, weekly trail, learning pulse, pattern insights, quick wins",
      "Pattern insights synthesised from real student data, not generic advice",
    ],
  },
];

const SUPPORTING_FEATURES = [
  {
    icon: ClipboardList,
    title: "Assessment generation",
    body: "Generate quizzes, exams, and benchmark assessments from uploaded materials with AI. Specify topics, difficulty, and question types. Every question can trace back to its source.",
  },
  {
    icon: RefreshCcw,
    title: "Structured retakes",
    body: "Comparable retake versions generated from your question bank or AI. Professor-controlled recovery policies define what students must do to earn a retake.",
  },
  {
    icon: AlertTriangle,
    title: "Early warning system",
    body: "Automatic detection of at-risk students based on misconception clusters, declining mastery, and confidence drift. Send one-click interventions.",
  },
  {
    icon: BarChart3,
    title: "Class analytics",
    body: "Per-concept mastery heatmaps, confidence calibration distributions, weak-topic identification, and remediation effectiveness tracking.",
  },
  {
    icon: BookOpen,
    title: "Adaptive practice lab",
    body: "Targeted exercises and AI mini-lessons for weak topics. Practice difficulty adapts to student performance. Boss rounds for retake prep.",
  },
  {
    icon: Lightbulb,
    title: "AI mini-lessons",
    body: "On-demand 5-minute lessons grounded in uploaded materials. Hook, teaching beats, analogy, common mistake, recap, concept check.",
  },
  {
    icon: Users,
    title: "Roster + course management",
    body: "Course join codes, manual enrollment, Canvas LMS roster sync, bulk operations. Multi-tenant University → Course → Enrollment hierarchy.",
  },
  {
    icon: GraduationCap,
    title: "Onboarding wizard",
    body: "First-run setup for both professors and students. Captures preferences, course interests, and learning goals to tailor the experience.",
  },
  {
    icon: Sparkles,
    title: "Gamification (optional)",
    body: "XP, levels, badges, streaks, daily quests. Designed to motivate without being childish — and easily turned off if you prefer pure academic framing.",
  },
];

export default function FeaturesPage() {
  return (
    <>
      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-20 pb-16 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-muted/50 px-3 py-1 text-sm text-muted-foreground mb-6">
          <Sparkles className="h-3.5 w-3.5" />
          Every feature in MasterAlp
        </div>
        <h1 className="text-5xl font-bold tracking-tight leading-[1.1] mb-6">
          The full adaptive
          <br />
          <span className="text-muted-foreground/60">learning toolkit.</span>
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto leading-relaxed">
          MasterAlp isn&rsquo;t a single feature dressed up as a product. It&rsquo;s
          an integrated learning engine where every piece compounds the others.
        </p>
      </section>

      {/* Flagship features — deep dive */}
      <section className="max-w-6xl mx-auto px-6 pb-20">
        <div className="space-y-16">
          {FLAGSHIP_FEATURES.map((feature, idx) => {
            const Icon = feature.icon;
            const toneClass = {
              primary: { bg: "bg-primary/10", text: "text-primary", border: "border-primary/20" },
              warning: { bg: "bg-warning/10", text: "text-warning", border: "border-warning/20" },
              info: { bg: "bg-info/10", text: "text-info", border: "border-info/20" },
              success: { bg: "bg-success/10", text: "text-success", border: "border-success/20" },
            }[feature.tone];

            return (
              <div
                key={feature.id}
                className="grid md:grid-cols-12 gap-8 items-start scroll-mt-24"
                id={feature.id}
              >
                <div className="md:col-span-5">
                  <div
                    className={cn(
                      "h-12 w-12 rounded-xl flex items-center justify-center mb-5",
                      toneClass.bg,
                    )}
                  >
                    <Icon className={cn("h-6 w-6", toneClass.text)} />
                  </div>
                  <h2 className="text-2xl font-semibold tracking-tight mb-3">
                    {feature.title}
                  </h2>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {feature.summary}
                  </p>
                </div>
                <div className="md:col-span-7">
                  <div
                    className={cn(
                      "rounded-2xl border bg-background p-6",
                      toneClass.border,
                    )}
                  >
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-4">
                      What&rsquo;s included
                    </p>
                    <ul className="space-y-3">
                      {feature.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-2.5 text-sm">
                          <span
                            className={cn(
                              "mt-1.5 h-1 w-1 rounded-full shrink-0",
                              toneClass.text.replace("text-", "bg-"),
                            )}
                          />
                          <span className="leading-relaxed">{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                {idx < FLAGSHIP_FEATURES.length - 1 && (
                  <div className="md:col-span-12 border-b border-border/60" />
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Supporting features grid */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-20">
          <div className="text-center mb-12">
            <h2 className="text-2xl font-bold tracking-tight mb-3">
              Plus everything else you&rsquo;d expect
            </h2>
            <p className="text-muted-foreground max-w-xl mx-auto">
              The supporting toolkit that makes MasterAlp a complete teaching
              platform — not just a research project.
            </p>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            {SUPPORTING_FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="rounded-xl border border-border/60 bg-background p-6"
                >
                  <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center mb-4">
                    <Icon className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <h3 className="text-base font-semibold mb-2">{f.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {f.body}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Trust strip */}
      <section className="border-t border-border/60">
        <div className="max-w-6xl mx-auto px-6 py-16">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            <div>
              <Shield className="h-5 w-5 mx-auto mb-2 text-muted-foreground" />
              <p className="text-sm font-semibold">FERPA compliant</p>
              <p className="text-xs text-muted-foreground mt-1">By design</p>
            </div>
            <div>
              <Brain className="h-5 w-5 mx-auto mb-2 text-muted-foreground" />
              <p className="text-sm font-semibold">Bring your own AI</p>
              <p className="text-xs text-muted-foreground mt-1">
                OpenAI, Anthropic, Gemini, or custom
              </p>
            </div>
            <div>
              <Network className="h-5 w-5 mx-auto mb-2 text-muted-foreground" />
              <p className="text-sm font-semibold">Canvas LMS ready</p>
              <p className="text-xs text-muted-foreground mt-1">
                OAuth roster sync + grade passback
              </p>
            </div>
            <div>
              <BarChart3 className="h-5 w-5 mx-auto mb-2 text-muted-foreground" />
              <p className="text-sm font-semibold">Real-time analytics</p>
              <p className="text-xs text-muted-foreground mt-1">No nightly batch</p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-20 text-center">
          <h2 className="text-3xl font-bold tracking-tight mb-4">
            See it for yourself
          </h2>
          <p className="text-muted-foreground mb-8 max-w-lg mx-auto">
            Bring your course content and watch the engine learn with you.
            $20/month, cancel anytime.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-4">
            <Link
              href="/register"
              className={cn(buttonVariants({ size: "lg" }), "h-12 px-8")}
            >
              Get started <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
            <Link
              href="/pricing"
              className={cn(
                buttonVariants({ size: "lg", variant: "outline" }),
                "h-12 px-8",
              )}
            >
              See pricing
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
