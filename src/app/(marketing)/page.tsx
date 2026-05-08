import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import {
  ArrowRight,
  Users,
  TrendingUp,
  Shield,
  Sparkles,
  Brain,
  BookOpen,
  BarChart3,
  Target,
  Rocket,
  Layers,
  Zap,
  CheckCircle2,
  Quote,
  Play,
} from "lucide-react";
import { HeroDirectorAnimation } from "@/components/marketing/HeroDirectorAnimation";
import { ThreePillars } from "@/components/marketing/ThreePillars";
import { DemoCTA } from "@/components/marketing/DemoCTA";
import { SocialProofCarousel } from "@/components/marketing/SocialProofCarousel";

export default function HomePage() {
  return (
    <>
      {/* ───────── HERO ───────── */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-teal-50/40 via-background to-background dark:from-teal-950/20" />
        <div className="max-w-7xl mx-auto px-6 pt-16 pb-20 lg:pt-24 lg:pb-28 grid lg:grid-cols-[1.15fr_1fr] gap-12 items-center">
          <div>
            <p className="text-sm font-semibold text-primary mb-4 tracking-tight">
              Assessment recovery, built for higher education.
            </p>
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.05] mb-6 text-balance">
              Find what your students were
              <br />
              <span className="text-primary">confidently wrong</span> about.
            </h1>
            <p className="text-lg text-muted-foreground mb-8 max-w-xl leading-relaxed">
              MasterAlp grades every answer with a confidence rating, separates
              real misconceptions from careless slips, and rebuilds each
              student&apos;s study plan around what they actually misunderstood.
            </p>
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 mb-10">
              <Link
                href="/register"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "brand-gradient h-12 px-7 shadow-lg shadow-teal-500/25 border-0",
                )}
              >
                Get Started Free <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
              <Link
                href="/demo"
                className={cn(
                  buttonVariants({ size: "lg", variant: "outline" }),
                  "h-12 px-7 gap-1.5",
                )}
              >
                <Play className="h-4 w-4" /> Try the demo
              </Link>
            </div>

            {/* Sub-highlights */}
            <div className="grid grid-cols-3 gap-4 max-w-md">
              <MiniHighlight
                title="Confidence-aware"
                subtitle="Adaptive Engine"
              />
              <MiniHighlight title="Personalized" subtitle="Study Plans" />
              <MiniHighlight title="Real Results" subtitle="Higher Mastery" />
            </div>
          </div>

          <HeroDirectorAnimation />
        </div>

        {/* Trust strip — honest about pilot status */}
        <div className="border-t border-border/60 bg-muted/30">
          <div className="max-w-7xl mx-auto px-6 py-6">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest text-center mb-3">
              In active pilot with
            </p>
            <div className="flex flex-wrap items-center justify-center gap-6 sm:gap-10 opacity-60">
              {["San José State University"].map((name) => (
                <span
                  key={name}
                  className="text-xs sm:text-sm font-semibold tracking-tight text-muted-foreground"
                >
                  {name}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ───────── 3 PILLARS (UX Wave 8 — concrete-surface variant) ───────── */}
      <ThreePillars />

      {/* ───────── DEMO CTA (UX Wave 8) ───────── */}
      <DemoCTA />

      {/* ───────── SOCIAL PROOF (UX Wave 8) ───────── */}
      <SocialProofCarousel />

      {/* ───────── SMARTER LEARNING / ISOMETRIC BLOCK ───────── */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-7xl mx-auto px-6 py-20 lg:py-24">
          <div className="grid lg:grid-cols-[1fr_1fr] gap-12 items-center">
            <div>
              <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-5 text-balance">
                Smarter learning.
                <br />
                <span className="text-primary">Better outcomes.</span>
              </h2>
              <p className="text-muted-foreground mb-7 leading-relaxed max-w-lg">
                Our confidence-aware adaptive engine continuously learns with
                you to maximize understanding and retention.
              </p>
              <div className="grid grid-cols-2 gap-3 max-w-lg">
                <MiniFeature
                  icon={Brain}
                  title="Understands You"
                  body="Tracks knowledge and confidence in real time."
                />
                <MiniFeature
                  icon={Zap}
                  title="Adapts Instantly"
                  body="Delivers the right content at the right difficulty."
                />
                <MiniFeature
                  icon={Target}
                  title="Proves Mastery"
                  body="Ensures durable learning with fewer gaps."
                />
                <MiniFeature
                  icon={Rocket}
                  title="Scales With You"
                  body="From one course to an entire institution."
                />
              </div>
            </div>

            <IsometricBlock />
          </div>
        </div>
      </section>

      {/* ───────── STATS STRIP ───────── */}
      <section>
        <div className="max-w-7xl mx-auto px-6 py-16">
          <div className="rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 p-8 md:p-12 relative overflow-hidden">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgb(23_162_184_/_0.2),_transparent_55%)]" />
            <div className="relative grid md:grid-cols-[1.3fr_2fr] gap-8 items-center">
              <div>
                <h3 className="text-3xl md:text-4xl font-bold text-white tracking-tight leading-tight text-balance">
                  Early momentum.
                  <br />
                  <span className="text-teal-300">Built for real classrooms.</span>
                </h3>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                <Stat value="2" label="Live Courses" />
                <Stat value="35+" label="Students in BUS 284" />
                <Stat value="CS 47" label="Active Pilot" />
                <Stat value="Real" label="Campus Feedback" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ───────── TESTIMONIAL — quote attributed only when verifiable ─── */}
      <section className="border-t border-border/60">
        <div className="max-w-5xl mx-auto px-6 py-16 lg:py-20">
          <div className="rounded-2xl border border-border/60 bg-card p-8 md:p-10 relative">
            <Quote className="absolute -top-4 left-8 h-8 w-8 text-primary bg-background px-1" />
            <blockquote className="text-xl md:text-2xl font-medium tracking-tight leading-relaxed text-balance mb-6">
              &ldquo;Atlas surfaces the questions my students were
              <em>confidently wrong</em> on. That&apos;s the office-hours
              conversation I&apos;d been missing.&rdquo;
            </blockquote>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-gradient-to-br from-teal-400 to-blue-500 flex items-center justify-center text-white font-semibold text-sm">
                AP
              </div>
              <div>
                <p className="text-sm font-semibold">
                  Prof. Anjali Paravastu
                </p>
                <p className="text-xs text-muted-foreground">
                  Computer Science, San José State University · pilot lead
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ───────── FINAL CTA ───────── */}
      <section className="border-t border-border/60 bg-muted/30">
        <div className="max-w-7xl mx-auto px-6 py-20 lg:py-24 text-center">
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-4 text-balance">
            Ready to transform learning outcomes?
          </h2>
          <p className="text-muted-foreground mb-8 max-w-lg mx-auto">
            Get started in minutes. Cancel anytime — no questions asked.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-3">
            <Link
              href="/register"
              className={cn(
                buttonVariants({ size: "lg" }),
                "brand-gradient h-12 px-8 border-0 shadow-lg shadow-teal-500/25",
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

// ── Building blocks ─────────────────────────────────────────

function MiniHighlight({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <div>
      <p className="text-sm font-semibold">{title}</p>
      <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
    </div>
  );
}

function PillarCard({
  icon: Icon,
  title,
  body,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-2xl border border-border/60 bg-card p-6 flex items-start gap-4 transition-all hover:shadow-lg hover:shadow-teal-500/10 hover:-translate-y-0.5">
      <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-teal-400/20 to-blue-500/20 flex items-center justify-center shrink-0">
        <Icon className="h-5 w-5 text-primary" />
      </div>
      <div>
        <p className="text-base font-semibold mb-1">{title}</p>
        <p className="text-sm text-muted-foreground leading-relaxed">{body}</p>
      </div>
    </div>
  );
}

function MiniFeature({
  icon: Icon,
  title,
  body,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-xl border border-border/60 bg-card p-4">
      <Icon className="h-4 w-4 text-primary mb-2" />
      <p className="text-sm font-semibold mb-1">{title}</p>
      <p className="text-xs text-muted-foreground leading-snug">{body}</p>
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <p className="text-3xl md:text-4xl font-bold text-white tracking-tight tabular-nums">
        {value}
      </p>
      <p className="text-xs text-teal-300/80 mt-1 font-medium">{label}</p>
    </div>
  );
}

function HeroMockCard() {
  return (
    <div className="relative isometric-blob">
      <div className="relative rounded-2xl border border-border bg-card shadow-xl shadow-teal-500/10 overflow-hidden">
        {/* Card header */}
        <div className="p-5 border-b border-border/60 flex items-center justify-between">
          <div>
            <p className="text-sm font-bold">Hi, Alex 👋</p>
            <p className="text-xs text-muted-foreground">Today&apos;s Plan</p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-teal-400 to-blue-500 flex items-center justify-center text-white text-xs font-bold">
            M
          </div>
        </div>

        {/* Big progress */}
        <div className="p-5 flex items-center gap-4 border-b border-border/60">
          <div className="relative h-20 w-20 shrink-0">
            <svg viewBox="0 0 36 36" className="h-20 w-20 -rotate-90">
              <circle
                cx="18"
                cy="18"
                r="15.5"
                fill="none"
                stroke="currentColor"
                className="text-muted/60"
                strokeWidth="3"
              />
              <circle
                cx="18"
                cy="18"
                r="15.5"
                fill="none"
                stroke="url(#ring-g)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray="82 100"
                pathLength={100}
              />
              <defs>
                <linearGradient id="ring-g" x1="0" x2="1" y1="0" y2="1">
                  <stop offset="0%" stopColor="#17A2B8" />
                  <stop offset="100%" stopColor="#0047AB" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-lg font-bold tabular-nums">82%</span>
              <span className="text-[9px] text-muted-foreground uppercase">
                Energy
              </span>
            </div>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold">Cell Respiration</p>
            <p className="text-[11px] text-muted-foreground mb-2">
              10 / 12 concepts mastered
            </p>
            <div className="h-1.5 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-teal-400 to-blue-500"
                style={{ width: "82%" }}
              />
            </div>
          </div>
        </div>

        {/* Action rows */}
        <div className="p-5 space-y-2.5">
          <MockRow
            icon={BookOpen}
            tone="primary"
            title="Practice Quiz"
            subtitle="Cell Respiration"
          />
          <MockRow
            icon={Layers}
            tone="info"
            title="Review"
            subtitle="Photosynthesis"
          />
          <MockRow
            icon={Sparkles}
            tone="warning"
            title="New Concept"
            subtitle="Enzyme Kinetics"
          />
        </div>

        <div className="p-5 pt-0">
          <div className="h-28 rounded-xl bg-gradient-to-br from-teal-50 to-blue-50 dark:from-teal-950/40 dark:to-blue-950/40 p-3 flex flex-col">
            <div className="flex items-center justify-between text-[10px] text-muted-foreground mb-2">
              <span className="font-semibold">Mastery Over Time</span>
              <span>This week</span>
            </div>
            <div className="flex-1 relative">
              <svg viewBox="0 0 200 60" className="w-full h-full" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="chart-g" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#17A2B8" stopOpacity="0.4" />
                    <stop offset="100%" stopColor="#17A2B8" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path
                  d="M0 45 L30 38 L60 40 L90 28 L120 24 L150 15 L180 12 L200 10 L200 60 L0 60 Z"
                  fill="url(#chart-g)"
                />
                <path
                  d="M0 45 L30 38 L60 40 L90 28 L120 24 L150 15 L180 12 L200 10"
                  fill="none"
                  stroke="#17A2B8"
                  strokeWidth="2"
                />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Floating badge */}
      <div className="absolute -top-3 -right-3 rounded-full bg-background border border-border shadow-lg px-3 py-1.5 flex items-center gap-1.5">
        <BarChart3 className="h-3.5 w-3.5 text-primary" />
        <span className="text-xs font-semibold">Confidence-aware</span>
      </div>
    </div>
  );
}

function MockRow({
  icon: Icon,
  tone,
  title,
  subtitle,
}: {
  icon: React.ComponentType<{ className?: string }>;
  tone: "primary" | "info" | "warning";
  title: string;
  subtitle: string;
}) {
  const toneClass = {
    primary: "bg-primary/10 text-primary",
    info: "bg-info/10 text-info",
    warning: "bg-warning/10 text-warning",
  }[tone];
  return (
    <div className="flex items-center gap-3 p-2.5 rounded-lg border border-border/60 bg-background">
      <div className={cn("h-8 w-8 rounded-lg flex items-center justify-center", toneClass)}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold truncate">{title}</p>
        <p className="text-[11px] text-muted-foreground truncate">
          {subtitle}
        </p>
      </div>
      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
    </div>
  );
}

function IsometricBlock() {
  return (
    <div className="relative isometric-blob flex items-center justify-center min-h-[360px]">
      <div className="relative w-full max-w-sm mx-auto">
        {/* Stacked cards giving isometric feel */}
        <div className="space-y-3">
          <FloatCard
            icon={CheckCircle2}
            title="Understands You"
            body="Tracks knowledge and confidence in real time."
            offset="ml-0"
          />
          <FloatCard
            icon={Zap}
            title="Adapts Instantly"
            body="Delivers the right content at the right difficulty."
            offset="ml-6"
          />
          <FloatCard
            icon={Target}
            title="Proves Mastery"
            body="Ensures durable learning with fewer gaps."
            offset="ml-12"
          />
        </div>
      </div>
    </div>
  );
}

function FloatCard({
  icon: Icon,
  title,
  body,
  offset,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  body: string;
  offset: string;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border/60 bg-card p-4 shadow-lg shadow-teal-500/5 relative",
        offset,
      )}
    >
      <div className="flex items-start gap-3">
        <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-teal-400 to-blue-500 flex items-center justify-center shrink-0">
          <Icon className="h-4.5 w-4.5 text-white" />
        </div>
        <div>
          <p className="text-sm font-semibold mb-0.5">{title}</p>
          <p className="text-xs text-muted-foreground leading-snug">{body}</p>
        </div>
      </div>
    </div>
  );
}
