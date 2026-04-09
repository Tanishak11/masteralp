"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { useStudyPlan } from "@/hooks/use-study-plan";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { NextStepHero } from "@/components/features/study-plan/next-step-hero";
import { cn } from "@/lib/utils";
import {
  BookMarked,
  ArrowRight,
  ChevronDown,
  Zap,
  RefreshCw,
  ClipboardList,
  Target,
  BookOpen,
  Flame,
  CheckCircle2,
} from "lucide-react";

// ───────────────────────────────────────────────────────────────────────────
//  Study plan — main page (guided learning loop).
//
//  DESIGN PRINCIPLE: one dominant next step, a few optional alternatives,
//  everything else progressive disclosure. The student should never have
//  to think "what do I click" — there's always exactly one obvious answer.
//
//  Previously this page tried to be a command-centre dashboard with 6+
//  equally-weighted panels (NextStepHero + WeeklyTrail + LearningPulse +
//  PatternInsights + QuickWinsPanel + RecentImprovements + FreshnessBanner).
//  That created option overload — students reported "too many choices".
//
//  The new layout, top to bottom:
//    1. Slim status strip (streak, readiness, today's minutes)
//    2. ONE hero next-step card — the most prominent thing on the page
//    3. Max 3 alternative chips — "Or try instead"
//    4. Stale-plan banner (only when regenerating)
//    5. Accordion: "Today's full path" — collapsed by default
//    6. Accordion: "Practice lab" — collapsed by default
//
//  Everything that used to be on the Today / Focus / Practice pages as
//  equally-weighted siblings is now either inside an accordion, behind a
//  link, or moved to the Progress tab.
// ───────────────────────────────────────────────────────────────────────────

const LEVEL_COPY: Record<string, string> = {
  RETAKE_READY: "You're ready — keep your edge sharp.",
  NEARLY_READY: "You're close. A focused push will get you over the line.",
  IMPROVING: "Real progress. Stay consistent.",
  BUILDING: "Foundations are forming.",
  NOT_READY: "Let's start with what matters most.",
};

export default function StudyPlanPage() {
  const router = useRouter();
  const { data: smartView, isLoading } = useStudyPlan();
  const [showFullPath, setShowFullPath] = useState(false);
  const [showPracticeLab, setShowPracticeLab] = useState(false);

  function openMission(missionId?: string | null) {
    const url = missionId
      ? `/student/study-plan/focus?highlight=${missionId}`
      : "/student/study-plan/focus";
    router.push(url);
  }

  if (isLoading) {
    return <StudyPlanSkeleton />;
  }

  if (!smartView || smartView.plans.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Study plan"
          description="Your guided path to mastery"
        />
        <Card>
          <CardContent>
            <EmptyState
              icon={BookMarked}
              title="Your study plan is waiting"
              description="Once you complete an assessment, Atlas will analyze your performance and build a personalized study plan grounded in your course materials."
              action={{ label: "Browse assessments", href: "/student/assessments" }}
              bordered
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  const {
    metrics,
    nextAction,
    todayFocus,
    quickStudySuggestions,
    plans,
    freshness,
  } = smartView;

  // ── Build the alternative secondary actions (max 3) ──
  // These surface as subtle chips below the hero. They are ALWAYS less
  // prominent than the hero. The "Or try instead" framing reinforces that
  // the student should start with the hero unless they have a reason not
  // to — decision fatigue is the thing we're minimising.
  const alternatives: Array<{
    id: string;
    label: string;
    reason: string;
    minutes?: number;
    icon: React.ReactNode;
    onClick: () => void;
  }> = [];

  const secondMission = todayFocus.missions.find(
    (m) => m.id !== nextAction?.missionId
  );
  if (secondMission) {
    alternatives.push({
      id: secondMission.id,
      label: secondMission.title.replace(/^(Fix|Learn|Practice):\s*/i, ""),
      reason: secondMission.whyShown,
      minutes: secondMission.estimatedMinutes ?? undefined,
      icon: <Target className="h-4 w-4" />,
      onClick: () => openMission(secondMission.id),
    });
  }

  const quickDrill = quickStudySuggestions.find(
    (s) => s.type === "practice_drill" || s.type === "micro_lesson"
  );
  if (quickDrill && alternatives.length < 3) {
    alternatives.push({
      id: `drill-${quickDrill.topicName ?? "any"}`,
      label: quickDrill.title,
      reason: quickDrill.reason,
      minutes: quickDrill.estimatedMinutes,
      icon: <Zap className="h-4 w-4" />,
      onClick: () =>
        quickDrill.missionId
          ? openMission(quickDrill.missionId)
          : router.push("/student/study-plan/practice"),
    });
  }

  if (alternatives.length < 3) {
    alternatives.push({
      id: "practice-lab",
      label: "Take a practice test",
      reason: "Mixed questions from your weak topics",
      icon: <BookOpen className="h-4 w-4" />,
      onClick: () => setShowPracticeLab(true),
    });
  }

  const primaryCourse = plans[0]?.course;
  const subtitle = primaryCourse
    ? `${primaryCourse.code} · ${LEVEL_COPY[metrics.readinessLevel] ?? "Personalized for your weak areas."}`
    : "Personalized for your weak areas.";

  return (
    <div className="space-y-6">
      <PageHeader title="Study plan" description={subtitle} />

      {/* Slim status strip — replaces the old full-card Learning Pulse.
          The full analytics view lives on the Progress tab. */}
      <StatusStrip
        streakDays={metrics.streakDays}
        readinessScore={metrics.readinessScore}
        completedToday={metrics.completedToday}
        totalToday={metrics.totalToday}
      />

      {/* Freshness banner — only when plan is regenerating */}
      {freshness?.isStale && (
        <FreshnessBanner reason={freshness.reason} />
      )}

      {/* THE HERO — one dominant next step. No siblings at its weight. */}
      {nextAction && (
        <NextStepHero
          type={nextAction.type}
          title={nextAction.title}
          reason={nextAction.reason}
          estimatedMinutes={nextAction.estimatedMinutes}
          courseName={nextAction.courseName}
          urgency={nextAction.urgency}
          masteryScore={nextAction.masteryScore}
          onStart={() => openMission(nextAction.missionId ?? undefined)}
        />
      )}

      {/* "Or try instead" — max 3 subtle alternatives */}
      {alternatives.length > 0 && (
        <AlternativesRow alternatives={alternatives} />
      )}

      {/* Progressive disclosure — the old Focus page content */}
      {todayFocus.missions.length > 0 && (
        <Accordion
          open={showFullPath}
          onToggle={() => setShowFullPath((v) => !v)}
          title="Today's full path"
          subtitle={`${todayFocus.completedCount} of ${todayFocus.totalCount} complete · ${todayFocus.estimatedMinutes} min total`}
          icon={<ClipboardList className="h-4 w-4" />}
        >
          <div className="space-y-2 pt-2">
            {todayFocus.missions.slice(0, 6).map((m) => {
              const isComplete = m.status === "COMPLETED";
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => openMission(m.id)}
                  className="flex w-full items-center gap-3 rounded-lg border border-border p-3 text-left transition-colors hover:bg-muted/30"
                >
                  <div
                    className={cn(
                      "flex h-6 w-6 items-center justify-center rounded-full shrink-0",
                      isComplete
                        ? "bg-success/15 text-success"
                        : m.urgency === "critical"
                          ? "bg-destructive/10 text-destructive"
                          : m.urgency === "important"
                            ? "bg-warning/10 text-warning"
                            : "bg-info/10 text-info"
                    )}
                  >
                    {isComplete ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <Target className="h-3.5 w-3.5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        "text-sm font-medium truncate",
                        isComplete && "text-muted-foreground line-through"
                      )}
                    >
                      {m.title}
                    </p>
                    <p className="text-xs text-muted-foreground line-clamp-1">
                      {m.whyShown}
                    </p>
                  </div>
                  {m.estimatedMinutes && (
                    <span className="text-[11px] text-muted-foreground shrink-0">
                      {m.estimatedMinutes} min
                    </span>
                  )}
                  <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
                </button>
              );
            })}
            {todayFocus.missions.length > 6 && (
              <Button variant="ghost" className="w-full justify-center text-xs" asChild>
                <Link href="/student/study-plan/focus">
                  View all {todayFocus.totalCount} focus areas
                </Link>
              </Button>
            )}
          </div>
        </Accordion>
      )}

      {/* Practice lab — deep link to the power-user destination */}
      <Accordion
        open={showPracticeLab}
        onToggle={() => setShowPracticeLab((v) => !v)}
        title="Practice lab"
        subtitle="Full practice tests, micro-lessons, and retake prep"
        icon={<BookOpen className="h-4 w-4" />}
      >
        <div className="space-y-3 pt-2">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Go deeper with a full timed practice test, generate a short
            lesson for a weak topic, or run the pre-retake challenge.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" asChild>
              <Link href="/student/study-plan/practice">
                <BookOpen className="mr-1.5 h-3.5 w-3.5" />
                Open practice lab
              </Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href="/student/study-plan/focus">
                <Target className="mr-1.5 h-3.5 w-3.5" />
                See all focus areas
              </Link>
            </Button>
          </div>
        </div>
      </Accordion>
    </div>
  );
}

// ── Slim status strip ─────────────────────────────────────────────────────

function StatusStrip({
  streakDays,
  readinessScore,
  completedToday,
  totalToday,
}: {
  streakDays: number;
  readinessScore: number;
  completedToday: number;
  totalToday: number;
}) {
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-muted/20 px-4 py-2.5">
      <StatusItem
        icon={<Flame className="h-3.5 w-3.5 text-warning" />}
        label={streakDays > 0 ? `${streakDays}-day streak` : "Start a streak"}
      />
      <div className="h-4 w-px bg-border" />
      <StatusItem
        icon={<Target className="h-3.5 w-3.5 text-primary" />}
        label={`${Math.round(readinessScore)}% ready`}
      />
      <div className="h-4 w-px bg-border" />
      <StatusItem
        icon={<CheckCircle2 className="h-3.5 w-3.5 text-success" />}
        label={`${completedToday}/${totalToday} today`}
      />
      <div className="ml-auto">
        <Link
          href="/student/study-plan/progress"
          className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-1"
        >
          View progress
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );
}

function StatusItem({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-1.5 text-xs font-medium">
      {icon}
      <span>{label}</span>
    </div>
  );
}

// ── Alternatives row ──────────────────────────────────────────────────────

function AlternativesRow({
  alternatives,
}: {
  alternatives: Array<{
    id: string;
    label: string;
    reason: string;
    minutes?: number;
    icon: React.ReactNode;
    onClick: () => void;
  }>;
}) {
  return (
    <div>
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Or try instead
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        {alternatives.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={a.onClick}
            className="group flex flex-col items-start gap-1 rounded-lg border border-border bg-background p-3 text-left transition-all hover:border-primary/40 hover:bg-muted/30 hover:shadow-sm"
          >
            <div className="flex w-full items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-md bg-muted/60 text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary transition-colors">
                {a.icon}
              </div>
              <span className="text-[13px] font-medium line-clamp-1">
                {a.label}
              </span>
              {a.minutes && (
                <span className="ml-auto text-[11px] text-muted-foreground">
                  {a.minutes}m
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground line-clamp-2 leading-snug">
              {a.reason}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Accordion ─────────────────────────────────────────────────────────────

function Accordion({
  open,
  onToggle,
  title,
  subtitle,
  icon,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-muted/20 transition-colors"
      >
        {icon && (
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-muted/50 text-foreground/70 shrink-0">
            {icon}
          </div>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold">{title}</p>
          {subtitle && (
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          )}
        </div>
        <ChevronDown
          className={cn(
            "h-4 w-4 text-muted-foreground transition-transform duration-200 shrink-0",
            open && "rotate-180"
          )}
        />
      </button>
      {open && (
        <CardContent className="border-t border-border pt-4">
          {children}
        </CardContent>
      )}
    </Card>
  );
}

// ── Freshness banner ──────────────────────────────────────────────────────

const REASON_COPY: Record<string, string> = {
  assessment_submitted: "your latest assessment results",
  mission_completed: "missions you just completed",
  mastery_shifted: "shifts in your topic mastery",
  calibration_drifted: "changes in your confidence calibration",
  misconception_detected: "a misconception we just detected",
  manual: "your latest activity",
};

function FreshnessBanner({ reason }: { reason: string | null }) {
  const reasonCopy = REASON_COPY[reason ?? "manual"] ?? "your latest activity";
  return (
    <div className="rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 flex items-center gap-3">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 shrink-0">
        <RefreshCw className="h-4 w-4 text-primary" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium leading-snug">
          Your plan is refreshing based on {reasonCopy}.
        </p>
        <p className="text-xs text-muted-foreground leading-snug mt-0.5">
          New recommendations will appear on your next visit.
        </p>
      </div>
    </div>
  );
}

// ── Loading skeleton ──────────────────────────────────────────────────────

function StudyPlanSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2 mb-4">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-96" />
      </div>
      <Skeleton className="h-12 w-full rounded-lg" />
      <Card className="py-0">
        <div className="h-0.5 bg-muted" />
        <div className="px-7 py-7 sm:px-9 sm:py-9">
          <Skeleton className="h-3 w-48 mb-5" />
          <Skeleton className="h-9 w-3/4 mb-4" />
          <Skeleton className="h-4 w-full mb-2" />
          <Skeleton className="h-4 w-5/6 mb-7" />
          <div className="flex gap-3">
            <Skeleton className="h-11 w-32" />
          </div>
        </div>
      </Card>
      <div className="grid gap-2 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-20 rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-14 w-full rounded-lg" />
      <Skeleton className="h-14 w-full rounded-lg" />
    </div>
  );
}
