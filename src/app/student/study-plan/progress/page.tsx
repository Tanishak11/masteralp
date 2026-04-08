"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { useStudyPlan } from "@/hooks/use-study-plan";
import { ProgressMomentum } from "@/components/features/study-plan/progress-momentum";
import { CollapsibleSection } from "@/components/features/study-plan/collapsible-section";
import { TopicHeatMap } from "@/components/features/gamification/readiness-meter";
import { XpDisplay } from "@/components/features/gamification/xp-display";
import { StreakDisplay } from "@/components/features/gamification/streak-display";
import { BadgeRow } from "@/components/features/gamification/badge-display";
import {
  TrendingUp,
  LayoutGrid,
  Flame,
  Award,
  Target,
  BarChart3,
  CheckCircle2,
  Trophy,
} from "lucide-react";
import { cn } from "@/lib/utils";

export default function StudyPlanProgressPage() {
  const { data: smartView, isLoading } = useStudyPlan();

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-xl" />)}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Skeleton className="h-36 rounded-xl" />
          <Skeleton className="h-36 rounded-xl" />
        </div>
        <Skeleton className="h-48 rounded-xl" />
      </div>
    );
  }

  if (!smartView || smartView.plans.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center justify-center py-16">
          <TrendingUp className="h-10 w-10 text-muted-foreground/40 mb-3" />
          <h3 className="text-base font-semibold">No progress data yet</h3>
          <p className="text-sm text-muted-foreground mt-1 max-w-md text-center">
            Complete assessments and study plan missions to start tracking your mastery progress.
          </p>
        </CardContent>
      </Card>
    );
  }

  const { metrics, progressData, topicMastery, gamification, plans } = smartView;

  const mastered = (topicMastery ?? []).filter(t => t.masteryState === "MASTERED").length;
  const strong = (topicMastery ?? []).filter(t => t.masteryState === "STRONG").length;
  const learning = (topicMastery ?? []).filter(t => t.masteryState === "LEARNING" || t.masteryState === "UNSTABLE").length;

  return (
    <div className="space-y-6">
      {/* Overview stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard icon={<CheckCircle2 className="h-4 w-4 text-emerald-500" />} label="Mastered" value={mastered} />
        <StatCard icon={<BarChart3 className="h-4 w-4 text-blue-500" />} label="Strong" value={strong} />
        <StatCard icon={<Target className="h-4 w-4 text-amber-500" />} label="Needs Work" value={learning} />
        <StatCard icon={<Trophy className="h-4 w-4 text-primary" />} label="Missions Done" value={`${metrics.totalMissionsCompleted}/${metrics.totalMissions}`} />
      </div>

      {/* XP + Streaks */}
      {gamification && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <XpDisplay
            totalXp={gamification.xp.totalXp}
            weeklyXp={gamification.xp.weeklyXp}
            level={gamification.xp.level}
          />
          {gamification.streaks.length > 0 ? (
            <Card>
              <CardContent className="py-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Flame className="h-4 w-4 text-orange-500" />
                  <p className="text-sm font-semibold">Streaks</p>
                </div>
                <StreakDisplay streaks={gamification.streaks.map(s => ({ type: s.type, current: s.current, longest: s.longest }))} />
                <p className="text-xs text-muted-foreground">{progressData.streakMessage}</p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="py-4 flex flex-col items-center justify-center text-center">
                <Flame className="h-8 w-8 text-muted-foreground/30 mb-2" />
                <p className="text-sm font-medium">Start a streak</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Complete study activities consistently to build your streak.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Topic mastery map per course */}
      {plans.map(plan => {
        const courseTopics = (topicMastery ?? []).filter(t => t.courseId === plan.course.id);
        if (courseTopics.length === 0) return null;

        return (
          <CollapsibleSection
            key={plan.course.id}
            title={`${plan.course.code} · Topic Mastery`}
            icon={<LayoutGrid className="h-4 w-4 text-primary" />}
            count={courseTopics.length}
            defaultOpen
          >
            <Card>
              <CardContent className="py-4">
                <TopicHeatMap topics={courseTopics.map(t => ({
                  topicName: t.topicName,
                  masteryState: t.masteryState,
                  readinessScore: t.readinessScore,
                  readinessLabel: t.readinessLabel,
                }))} />
              </CardContent>
            </Card>
          </CollapsibleSection>
        );
      })}

      {/* Progress & momentum */}
      <CollapsibleSection
        title="Progress & Momentum"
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

      {/* Badges */}
      {gamification && gamification.badges.length > 0 && (
        <CollapsibleSection
          title="Badges Earned"
          icon={<Award className="h-4 w-4 text-violet-500" />}
          count={gamification.badges.length}
          defaultOpen={false}
        >
          <Card>
            <CardContent className="py-4">
              <BadgeRow badges={gamification.badges} maxVisible={12} />
            </CardContent>
          </Card>
        </CollapsibleSection>
      )}
    </div>
  );
}

function StatCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: number | string }) {
  return (
    <Card>
      <CardContent className="pt-4 pb-3">
        <div className="flex items-center gap-2 mb-1">
          {icon}
          <p className="text-xs text-muted-foreground">{label}</p>
        </div>
        <p className="text-xl font-bold tabular-nums">{value}</p>
      </CardContent>
    </Card>
  );
}
