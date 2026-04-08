"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useStudyPlan } from "@/hooks/use-study-plan";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { NextStepHero } from "@/components/features/study-plan/next-step-hero";
import { WeeklyTrail } from "@/components/features/study-plan/weekly-trail";
import { LearningPulse } from "@/components/features/study-plan/learning-pulse";
import {
  PatternInsights,
  type PatternInsight,
} from "@/components/features/study-plan/pattern-insights";
import {
  QuickWinsPanel,
  type QuickWin,
} from "@/components/features/study-plan/quick-wins-panel";
import { RecentImprovements } from "@/components/features/study-plan/recent-improvements";
import { BookMarked, ArrowRight, Sparkles } from "lucide-react";

const LEVEL_COPY: Record<string, string> = {
  RETAKE_READY: "You're ready to retake — keep your edge sharp.",
  NEARLY_READY: "You're close. A focused push will get you over the line.",
  IMPROVING: "Real progress. Stay consistent and keep refining.",
  BUILDING: "Foundations are forming. Today's work compounds quickly.",
  NOT_READY: "Let's start with what matters most.",
};

export default function StudyPlanPage() {
  const router = useRouter();
  const { data: smartView, isLoading } = useStudyPlan();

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
          title="Study Plan"
          description="Your personal learning command center"
        />
        <Card>
          <CardContent>
            <EmptyState
              icon={BookMarked}
              title="Your study plan is waiting"
              description="Once you complete an assessment, Atlas will analyze your performance and create a personalized study plan that targets your exact weak areas with explanations grounded in your course materials."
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
    weakAreas,
    progressData,
    confidenceInsights,
    quickStudySuggestions,
    plans,
    freshness,
  } = smartView;

  // ── Build the trail (top 3 missions, prefer in-progress + critical) ──
  const trailMissions = todayFocus.missions.slice(0, 3).map((m) => ({
    id: m.id,
    title: m.title,
    whyShown: m.whyShown,
    estimatedMinutes: m.estimatedMinutes,
    status: m.status,
    type: m.type,
    urgency: m.urgency,
  }));

  // ── Synthesize pattern insights from existing data ──
  // The previous page surfaced these as "Top Priorities" — we reframe them
  // pedagogically: each one explains a *pattern*, not just a metric.
  const patternInsights: PatternInsight[] = [];

  // Misconceptions get top billing — they teach the most when corrected
  const misconceptions = weakAreas.filter((w) => w.type === "misconception").slice(0, 2);
  for (const w of misconceptions) {
    patternInsights.push({
      id: w.missionId ?? `m-${w.name}`,
      title: w.name,
      body: w.confidenceSignal
        ? `${w.reason} ${w.confidenceSignal}`
        : `${w.reason} Current mastery is around ${Math.round(w.score)}%. A short corrective lesson can unblock this.`,
      kind: "misconception",
      tag: w.estimatedMinutes ? `${w.estimatedMinutes} min` : undefined,
      actionLabel: "Run corrective lesson",
      onAction: () => openMission(w.missionId ?? undefined),
    });
  }

  // Calibration insight — only if we have meaningful data
  if (
    confidenceInsights &&
    confidenceInsights.totalResponses >= 10 &&
    confidenceInsights.overconfidentTopics.length > 0
  ) {
    const topics = confidenceInsights.overconfidentTopics.slice(0, 3).join(", ");
    patternInsights.push({
      id: "calibration-overconfident",
      title: "You're overconfident on a few topics",
      body: `Across ${confidenceInsights.totalResponses} responses, you've answered confidently but incorrectly on ${topics}. ${confidenceInsights.recommendation}`,
      kind: "calibration",
      actionLabel: "See confidence breakdown",
      onAction: () => router.push("/student/study-plan/insights"),
    });
  }

  // If there are gap-type weak areas without misconceptions, surface one
  if (patternInsights.length < 3) {
    const decline = weakAreas.find((w) => w.trend === "declining");
    if (decline) {
      patternInsights.push({
        id: decline.missionId ?? `d-${decline.name}`,
        title: `${decline.name} is slipping`,
        body: `Your performance on ${decline.name} has declined recently. ${decline.reason}`,
        kind: "decline",
        tag: decline.estimatedMinutes ? `${decline.estimatedMinutes} min` : undefined,
        actionLabel: "Refresh this topic",
        onAction: () => openMission(decline.missionId ?? undefined),
      });
    }
  }

  // ── Quick wins from quickStudySuggestions ──
  const quickWins: QuickWin[] = quickStudySuggestions.slice(0, 3).map((s, idx) => ({
    id: `${s.type}-${idx}`,
    title: s.title,
    body: s.reason,
    estimatedMinutes: s.estimatedMinutes,
    kind:
      s.type === "practice_drill"
        ? "drill"
        : s.type === "micro_lesson"
        ? "lesson"
        : "review",
    onClick: () =>
      s.missionId ? openMission(s.missionId) : router.push("/student/study-plan/practice"),
  }));

  // ── Course-aware page subtitle ──
  const primaryCourse = plans[0]?.course;
  const subtitle = primaryCourse
    ? `${primaryCourse.code} · ${LEVEL_COPY[metrics.readinessLevel] ?? "Personalized for your weak areas."}`
    : "Personalized for your weak areas.";

  return (
    <div className="space-y-6">
      <PageHeader title="Study Plan" description={subtitle}>
        <Button variant="outline" size="sm" asChild>
          <Link href="/student/study-plan/progress">
            View progress
            <ArrowRight className="h-4 w-4 ml-1" />
          </Link>
        </Button>
      </PageHeader>

      {/* FRESHNESS BANNER — shows when the plan is being regenerated based
          on the student's latest activity */}
      {freshness?.isStale && (
        <FreshnessBanner
          reason={freshness.reason}
          staleSince={freshness.staleSince}
        />
      )}

      {/* HERO — the single most important thing on the page */}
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
          onSkip={() =>
            trailMissions.length > 1 ? openMission(trailMissions[1].id) : undefined
          }
        />
      )}

      {/* TRAIL + PULSE — what's on your path, how you're trending */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {trailMissions.length > 0 && (
            <WeeklyTrail
              missions={trailMissions}
              totalCount={todayFocus.totalCount}
              completedCount={todayFocus.completedCount}
              onMissionClick={openMission}
            />
          )}
        </div>
        <div>
          <LearningPulse
            readinessScore={metrics.readinessScore}
            readinessLabel={metrics.readinessLevel}
            overallTrend={progressData.overallTrend}
            improvementVelocity={progressData.improvementVelocity}
            calibrationScore={metrics.calibrationScore}
            streakDays={metrics.streakDays}
            weeklyActivity={progressData.weeklyActivity}
          />
        </div>
      </div>

      {/* PATTERN INSIGHTS — why you're struggling */}
      {patternInsights.length > 0 && <PatternInsights insights={patternInsights} />}

      {/* QUICK WINS + RECENT IMPROVEMENTS */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {quickWins.length > 0 && <QuickWinsPanel wins={quickWins} />}
        {progressData.recentWins.length > 0 && (
          <RecentImprovements wins={progressData.recentWins} />
        )}
      </div>
    </div>
  );
}

// ── Freshness banner ────────────────────────────────────────────────────────
//
// Shown when one or more of the student's plans is flagged stale by the
// server. The plan is being regenerated in the background based on the
// student's latest activity (a new assessment, a completed mission, etc.).

const REASON_COPY: Record<string, string> = {
  assessment_submitted: "your latest assessment results",
  mission_completed: "missions you just completed",
  mastery_shifted: "shifts in your topic mastery",
  calibration_drifted: "changes in your confidence calibration",
  misconception_detected: "a misconception we just detected",
  manual: "your latest activity",
};

function FreshnessBanner({
  reason,
  staleSince,
}: {
  reason: string | null;
  staleSince: string | null;
}) {
  const reasonCopy = REASON_COPY[reason ?? "manual"] ?? "your latest activity";
  const ageMin = staleSince
    ? Math.max(1, Math.round((Date.now() - new Date(staleSince).getTime()) / 60000))
    : null;

  return (
    <div className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 flex items-center gap-3">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 shrink-0">
        <Sparkles className="h-4 w-4 text-primary" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium leading-snug">
          Your plan is refreshing based on {reasonCopy}.
        </p>
        <p className="text-xs text-muted-foreground leading-snug mt-0.5">
          Recommendations will update on your next visit.
          {ageMin !== null && ageMin < 60 && ` Updated ${ageMin}m ago.`}
        </p>
      </div>
    </div>
  );
}

function StudyPlanSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2 mb-8">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-96" />
      </div>

      {/* Hero skeleton */}
      <Card className="py-0">
        <div className="h-0.5 bg-muted" />
        <div className="px-7 py-7 sm:px-9 sm:py-9">
          <Skeleton className="h-3 w-48 mb-5" />
          <Skeleton className="h-9 w-3/4 mb-4" />
          <Skeleton className="h-4 w-full mb-2" />
          <Skeleton className="h-4 w-5/6 mb-7" />
          <div className="flex gap-3">
            <Skeleton className="h-11 w-32" />
            <Skeleton className="h-11 w-28" />
          </div>
        </div>
      </Card>

      {/* Trail + pulse skeleton */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card>
            <div className="px-4 pt-4 pb-2">
              <Skeleton className="h-5 w-40" />
            </div>
            <CardContent>
              <div className="space-y-4">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex gap-4">
                    <Skeleton className="h-6 w-6 rounded-full shrink-0" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-3/4" />
                      <Skeleton className="h-3 w-full" />
                      <Skeleton className="h-3 w-1/4" />
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
        <Card>
          <div className="px-4 pt-4 pb-2">
            <Skeleton className="h-5 w-32" />
          </div>
          <CardContent className="space-y-5">
            <div>
              <Skeleton className="h-3 w-20 mb-2" />
              <Skeleton className="h-8 w-24 mb-2" />
              <Skeleton className="h-1.5 w-full" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Pattern insights skeleton */}
      <Card>
        <div className="px-4 pt-4 pb-2 space-y-1">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-3 w-72" />
        </div>
        <CardContent>
          <div className="space-y-4">
            {[0, 1].map((i) => (
              <div key={i} className="flex gap-4">
                <Skeleton className="h-4 w-4 rounded shrink-0 mt-1" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-5/6" />
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
