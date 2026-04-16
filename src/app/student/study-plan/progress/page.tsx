"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useStudyPlan } from "@/hooks/use-study-plan";
import { ProgressMomentum } from "@/components/features/study-plan/progress-momentum";
import { ConfidenceInsightsCard } from "@/components/features/study-plan/confidence-insights";
import { TopicHeatMap } from "@/components/features/gamification/readiness-meter";
import { XpDisplay } from "@/components/features/gamification/xp-display";
import { StreakDisplay } from "@/components/features/gamification/streak-display";
import { BadgeRow } from "@/components/features/gamification/badge-display";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { EmptyState } from "@/components/layout/empty-state";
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

export default function StudyPlanProgressPage() {
  const { data: smartView, isLoading } = useStudyPlan();

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="space-y-2 mb-8">
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-4 w-96" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Skeleton className="h-36 rounded-xl" />
          <Skeleton className="h-36 rounded-xl" />
        </div>
        <Skeleton className="h-48 rounded-xl" />
      </div>
    );
  }

  if (!smartView || smartView.plans.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Progress"
          description="Your learning trajectory over time."
        />
        <Card>
          <CardContent>
            <EmptyState
              icon={TrendingUp}
              title="No progress data yet"
              description="Complete assessments and study plan missions to start tracking your mastery progress."
              action={{ label: "Browse assessments", href: "/student/assessments" }}
              bordered
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  const { metrics, progressData, topicMastery, gamification, plans, confidenceInsights } = smartView;

  const mastered = (topicMastery ?? []).filter((t) => t.masteryState === "MASTERED").length;
  const strong = (topicMastery ?? []).filter((t) => t.masteryState === "STRONG").length;
  const learning = (topicMastery ?? []).filter(
    (t) => t.masteryState === "LEARNING" || t.masteryState === "UNSTABLE",
  ).length;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Progress"
        description="Your learning trajectory over time."
      />

      {/* Overview stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          label="Mastered"
          value={mastered}
          icon={CheckCircle2}
          iconClassName="bg-success/10"
        />
        <StatCard
          label="Strong"
          value={strong}
          icon={BarChart3}
          iconClassName="bg-info/10"
        />
        <StatCard
          label="Needs work"
          value={learning}
          icon={Target}
          iconClassName="bg-warning/10"
        />
        <StatCard
          label="Missions done"
          value={`${metrics.totalMissionsCompleted}/${metrics.totalMissions}`}
          icon={Trophy}
        />
      </div>

      {/* XP + Streaks */}
      {gamification && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <XpDisplay
            totalXp={gamification.xp.totalXp}
            weeklyXp={gamification.xp.weeklyXp}
            level={gamification.xp.level}
          />
          {gamification.streaks.length > 0 ? (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-warning/10">
                    <Flame className="h-4 w-4 text-warning" />
                  </div>
                  <CardTitle className="font-semibold">Streaks</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <StreakDisplay
                  streaks={gamification.streaks.map((s) => ({
                    type: s.type,
                    current: s.current,
                    longest: s.longest,
                  }))}
                />
                <p className="text-xs text-muted-foreground">{progressData.streakMessage}</p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent>
                <EmptyState
                  icon={Flame}
                  title="Start a streak"
                  description="Complete study activities consistently to build your streak."
                  compact
                  bordered
                />
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Topic mastery map per course */}
      {plans.map((plan) => {
        const courseTopics = (topicMastery ?? []).filter((t) => t.courseId === plan.course.id);
        if (courseTopics.length === 0) return null;

        return (
          <Card key={plan.course.id}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
                    <LayoutGrid className="h-4 w-4 text-primary" />
                  </div>
                  <CardTitle className="font-semibold">
                    {plan.course.code} &middot; topic mastery
                  </CardTitle>
                </div>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {courseTopics.length} topics
                </span>
              </div>
            </CardHeader>
            <CardContent>
              <TopicHeatMap
                topics={courseTopics.map((t) => ({
                  topicName: t.topicName,
                  masteryState: t.masteryState,
                  readinessScore: t.readinessScore,
                  readinessLabel: t.readinessLabel,
                }))}
              />
            </CardContent>
          </Card>
        );
      })}

      {/* Progress & momentum */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
              <TrendingUp className="h-4 w-4 text-primary" />
            </div>
            <CardTitle className="font-semibold">Momentum</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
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
        </CardContent>
      </Card>

      {/* Confidence calibration — moved here from the old Insights tab.
          This is the reflective, "how honest are you with yourself about
          what you know?" section. Only shown when we have enough data to
          say something real. */}
      {confidenceInsights && confidenceInsights.totalResponses >= 10 && (
        <ConfidenceInsightsCard
          calibrationScore={confidenceInsights.calibrationScore}
          totalResponses={confidenceInsights.totalResponses}
          overconfidentTopics={confidenceInsights.overconfidentTopics}
          underconfidentTopics={confidenceInsights.underconfidentTopics}
          wellCalibratedCount={confidenceInsights.wellCalibratedCount}
          message={confidenceInsights.message}
          recommendation={confidenceInsights.recommendation}
        />
      )}

      {/* Badges */}
      {gamification && gamification.badges.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
                  <Award className="h-4 w-4 text-primary" />
                </div>
                <CardTitle className="font-semibold">Badges earned</CardTitle>
              </div>
              <span className="text-xs text-muted-foreground tabular-nums">
                {gamification.badges.length}
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <BadgeRow badges={gamification.badges} maxVisible={12} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
