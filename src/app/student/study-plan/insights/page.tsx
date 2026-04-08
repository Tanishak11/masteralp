"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useStudyPlan } from "@/hooks/use-study-plan";
import { ConfidenceInsightsCard } from "@/components/features/study-plan/confidence-insights";
import { CollapsibleSection } from "@/components/features/study-plan/collapsible-section";
import {
  Brain,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Lightbulb,
  CheckCircle2,
} from "lucide-react";

export default function StudyPlanInsightsPage() {
  const { data: smartView, isLoading } = useStudyPlan();

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-40 rounded-xl" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-32 rounded-xl" />
          <Skeleton className="h-32 rounded-xl" />
        </div>
        <Skeleton className="h-48 rounded-xl" />
      </div>
    );
  }

  if (!smartView) return null;

  const { confidenceInsights, topicMastery, weakAreas } = smartView;

  const overconfident = (topicMastery ?? []).filter(t => t.calibrationScore < 0.3 && t.practiceCount >= 3 && t.masteryState !== "MASTERED");
  const underconfident = (topicMastery ?? []).filter(t => t.calibrationScore > 0.8 && t.masteryState === "STRONG");
  const improving = (topicMastery ?? []).filter(t => t.improvementTrend > 0.05);
  const declining = (topicMastery ?? []).filter(t => t.improvementTrend < -0.05);

  const hasContent = confidenceInsights || overconfident.length > 0 || underconfident.length > 0 || improving.length > 0 || declining.length > 0 || weakAreas.length > 0;

  if (!hasContent) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center justify-center py-16">
          <Brain className="h-10 w-10 text-muted-foreground/40 mb-3" />
          <h3 className="text-base font-semibold">Insights coming soon</h3>
          <p className="text-sm text-muted-foreground mt-1 max-w-md text-center">
            As you complete more practice and assessments, Atlas will surface confidence patterns,
            trends, and personalized recommendations here.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Confidence calibration */}
      {confidenceInsights && (
        <CollapsibleSection
          title="Confidence Calibration"
          icon={<Brain className="h-4 w-4 text-blue-500" />}
          defaultOpen
        >
          <ConfidenceInsightsCard {...confidenceInsights} hideHeader />
        </CollapsibleSection>
      )}

      {/* Confidence mismatches */}
      {(overconfident.length > 0 || underconfident.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {overconfident.length > 0 && (
            <Card className="border-red-200/40 dark:border-red-800/40">
              <CardContent className="pt-4 pb-3">
                <div className="flex items-center gap-2 mb-3">
                  <AlertTriangle className="h-4 w-4 text-red-500" />
                  <p className="text-sm font-semibold">Overconfident Areas</p>
                  <Badge variant="destructive" className="text-[10px] ml-auto">{overconfident.length}</Badge>
                </div>
                <p className="text-xs text-muted-foreground mb-3">
                  You feel confident here but your accuracy says otherwise. Extra focus needed.
                </p>
                <div className="space-y-2">
                  {overconfident.slice(0, 5).map(t => (
                    <TopicRow key={`${t.courseId}-${t.topicName}`} name={t.topicName} score={t.readinessScore} dotColor="bg-red-400" />
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {underconfident.length > 0 && (
            <Card className="border-emerald-200/40 dark:border-emerald-800/40">
              <CardContent className="pt-4 pb-3">
                <div className="flex items-center gap-2 mb-3">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <p className="text-sm font-semibold">Underconfident Areas</p>
                  <Badge className="text-[10px] ml-auto bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300 border-0">{underconfident.length}</Badge>
                </div>
                <p className="text-xs text-muted-foreground mb-3">
                  You&apos;re doing better than you think. Trust your preparation.
                </p>
                <div className="space-y-2">
                  {underconfident.slice(0, 5).map(t => (
                    <TopicRow key={`${t.courseId}-${t.topicName}`} name={t.topicName} score={t.readinessScore} dotColor="bg-emerald-400" />
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Trend analysis */}
      {(improving.length > 0 || declining.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {improving.length > 0 && (
            <Card>
              <CardContent className="pt-4 pb-3">
                <div className="flex items-center gap-2 mb-3">
                  <TrendingUp className="h-4 w-4 text-emerald-500" />
                  <p className="text-sm font-semibold">Improving Topics</p>
                </div>
                <div className="space-y-2">
                  {improving.slice(0, 5).map(t => (
                    <div key={`${t.courseId}-${t.topicName}`} className="flex items-center gap-2 text-sm">
                      <TrendingUp className="h-3 w-3 text-emerald-400 shrink-0" />
                      <span className="flex-1 truncate">{t.topicName}</span>
                      <span className="text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">
                        +{Math.round(t.improvementTrend * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {declining.length > 0 && (
            <Card>
              <CardContent className="pt-4 pb-3">
                <div className="flex items-center gap-2 mb-3">
                  <TrendingDown className="h-4 w-4 text-red-500" />
                  <p className="text-sm font-semibold">Declining Topics</p>
                </div>
                <p className="text-xs text-muted-foreground mb-3">
                  These areas need attention to prevent further decline.
                </p>
                <div className="space-y-2">
                  {declining.slice(0, 5).map(t => (
                    <div key={`${t.courseId}-${t.topicName}`} className="flex items-center gap-2 text-sm">
                      <TrendingDown className="h-3 w-3 text-red-400 shrink-0" />
                      <span className="flex-1 truncate">{t.topicName}</span>
                      <span className="text-xs text-red-600 dark:text-red-400 tabular-nums">
                        {Math.round(t.improvementTrend * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Study recommendations */}
      {weakAreas.length > 0 && (
        <Card>
          <CardContent className="pt-4 pb-3">
            <div className="flex items-center gap-2 mb-3">
              <Lightbulb className="h-4 w-4 text-amber-500" />
              <p className="text-sm font-semibold">Study Recommendations</p>
            </div>
            <div className="space-y-3">
              {weakAreas.slice(0, 5).map((area, i) => (
                <div key={`${area.courseId}-${area.name}-${i}`} className="rounded-lg border p-3">
                  <div className="flex items-center gap-2 mb-1">
                    <Badge
                      variant={area.urgency === "critical" ? "destructive" : "secondary"}
                      className="text-[10px]"
                    >
                      {area.urgency}
                    </Badge>
                    <span className="text-sm font-medium">{area.name}</span>
                    <span className="text-xs text-muted-foreground ml-auto tabular-nums">
                      ~{area.estimatedMinutes} min
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{area.reason}</p>
                  {area.confidenceSignal && (
                    <p className="text-xs text-amber-600 dark:text-amber-400 mt-1 flex items-center gap-1">
                      <Brain className="h-3 w-3" />
                      {area.confidenceSignal}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function TopicRow({ name, score, dotColor }: { name: string; score: number; dotColor: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <div className={`h-2 w-2 rounded-full ${dotColor}`} />
      <span className="flex-1 truncate">{name}</span>
      <span className="text-xs text-muted-foreground tabular-nums">{Math.round(score)}%</span>
    </div>
  );
}
