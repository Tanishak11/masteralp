"use client";

import { useRouter } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { SmartHeader } from "@/components/features/study-plan/smart-header";
import { NextActionHero } from "@/components/features/study-plan/next-action-hero";
import { TodayFocus } from "@/components/features/study-plan/today-focus";
import { QuickStudyBar } from "@/components/features/study-plan/quick-study-bar";
import { CollapsibleSection } from "@/components/features/study-plan/collapsible-section";
import { DailyQuestList } from "@/components/features/gamification/quest-card";
import { WeakAreaList } from "@/components/features/study-plan/weak-area-list";
import { ProgressMomentum } from "@/components/features/study-plan/progress-momentum";
import { useStudyPlan } from "@/hooks/use-study-plan";
import {
  BookMarked,
  CalendarDays,
  Sparkles,
  Target,
  Trophy,
  Zap,
  AlertCircle,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";

export default function StudyPlanTodayPage() {
  const router = useRouter();
  const { data: smartView, isLoading } = useStudyPlan();

  function navigateToFocus(missionId?: string) {
    const url = missionId
      ? `/student/study-plan/focus?highlight=${missionId}`
      : "/student/study-plan/focus";
    router.push(url);
  }

  function navigateToPractice() {
    router.push("/student/study-plan/practice");
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-4 w-80" />
        </div>
        <div className="flex gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-36 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-32 rounded-xl" />
        <div className="space-y-3">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-20 rounded-xl" />
          <Skeleton className="h-20 rounded-xl" />
        </div>
      </div>
    );
  }

  if (!smartView || smartView.plans.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center justify-center py-20">
          <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/10 to-primary/5">
            <BookMarked className="h-8 w-8 text-primary/60" />
          </div>
          <h3 className="mb-2 text-lg font-semibold">Your study plan is waiting</h3>
          <p className="max-w-lg text-center text-sm text-muted-foreground leading-relaxed">
            Once you complete an assessment, Atlas will analyze your performance and create a
            personalized study plan that targets your exact weak areas with AI-powered
            explanations, adaptive practice, and progress tracking — all grounded in your
            course materials.
          </p>
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-lg w-full">
            {[
              { icon: <Sparkles className="h-5 w-5 text-amber-500" />, title: "AI Explanations", desc: "Personalized to your exact mistakes" },
              { icon: <Target className="h-5 w-5 text-blue-500" />, title: "Smart Prioritization", desc: "Focus on what matters most" },
              { icon: <Zap className="h-5 w-5 text-red-500" />, title: "Adaptive Practice", desc: "Questions that target your gaps" },
            ].map((f) => (
              <div key={f.title} className="flex flex-col items-center text-center p-4 rounded-xl bg-muted/30 border border-dashed">
                <div className="mb-2">{f.icon}</div>
                <p className="text-sm font-medium">{f.title}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{f.desc}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  const {
    greeting,
    statusMessage,
    metrics,
    nextAction,
    todayFocus,
    quickStudySuggestions,
    weakAreas,
    progressData,
    gamification,
  } = smartView;

  const topWeakAreas = weakAreas.slice(0, 3);

  return (
    <div className="space-y-6">
      <SmartHeader greeting={greeting} statusMessage={statusMessage} metrics={metrics} />

      {nextAction && (
        <NextActionHero
          type={nextAction.type}
          title={nextAction.title}
          reason={nextAction.reason}
          estimatedMinutes={nextAction.estimatedMinutes}
          courseName={nextAction.courseName}
          urgency={nextAction.urgency}
          masteryScore={nextAction.masteryScore}
          onStart={() => navigateToFocus(nextAction.missionId ?? undefined)}
        />
      )}

      {todayFocus.totalCount > 0 && (
        <CollapsibleSection
          title="Today's Focus"
          subtitle={`~${todayFocus.estimatedMinutes} min · ${todayFocus.completedCount}/${todayFocus.totalCount} done`}
          icon={<CalendarDays className="h-4 w-4 text-primary" />}
          defaultOpen
        >
          <TodayFocus
            missions={todayFocus.missions as Parameters<typeof TodayFocus>[0]["missions"]}
            estimatedMinutes={todayFocus.estimatedMinutes}
            completedCount={todayFocus.completedCount}
            totalCount={todayFocus.totalCount}
            onMissionClick={(id) => navigateToFocus(id)}
            hideHeader
          />
        </CollapsibleSection>
      )}

      {quickStudySuggestions.length > 0 && (
        <CollapsibleSection
          title="Quick Study"
          subtitle="Got a few minutes?"
          icon={<Zap className="h-4 w-4 text-amber-500" />}
          count={quickStudySuggestions.length}
          defaultOpen
        >
          <QuickStudyBar
            suggestions={quickStudySuggestions}
            onSuggestionClick={() => navigateToPractice()}
            hideHeader
          />
        </CollapsibleSection>
      )}

      {topWeakAreas.length > 0 && (
        <CollapsibleSection
          title="Top Priorities"
          icon={<AlertCircle className="h-4 w-4 text-amber-500" />}
          count={weakAreas.length}
          defaultOpen
        >
          <WeakAreaList
            areas={topWeakAreas}
            onAreaClick={(id) => navigateToFocus(id)}
            hideHeader
          />
          {weakAreas.length > 3 && (
            <Link
              href="/student/study-plan/focus"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline mt-3"
            >
              View all {weakAreas.length} focus areas →
            </Link>
          )}
        </CollapsibleSection>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <CollapsibleSection
          title="Momentum"
          icon={<TrendingUp className="h-4 w-4 text-primary" />}
          defaultOpen
        >
          <ProgressMomentum
            overallTrend={progressData.overallTrend}
            improvementVelocity={progressData.improvementVelocity}
            recentWins={progressData.recentWins}
            weeklyActivity={progressData.weeklyActivity}
            missionsCompletedThisWeek={progressData.missionsCompletedThisWeek}
            streakMessage={progressData.streakMessage}
            streakDays={metrics.streakDays}
            hideHeader
          />
        </CollapsibleSection>

        {gamification && gamification.quests.length > 0 && (
          <CollapsibleSection
            title="Daily Quests"
            icon={<Trophy className="h-4 w-4 text-amber-500" />}
            count={gamification.quests.filter((q) => !q.isCompleted).length}
            defaultOpen
          >
            <DailyQuestList quests={gamification.quests} />
          </CollapsibleSection>
        )}
      </div>
    </div>
  );
}
