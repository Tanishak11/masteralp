"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useStudyPlan } from "@/hooks/use-study-plan";
import { ConfidenceInsightsCard } from "@/components/features/study-plan/confidence-insights";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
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
        <div className="space-y-2 mb-8">
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-4 w-96" />
        </div>
        <Skeleton className="h-40 rounded-xl" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Skeleton className="h-32 rounded-xl" />
          <Skeleton className="h-32 rounded-xl" />
        </div>
        <Skeleton className="h-48 rounded-xl" />
      </div>
    );
  }

  if (!smartView) return null;

  const { confidenceInsights, topicMastery, weakAreas } = smartView;

  const overconfident = (topicMastery ?? []).filter(
    (t) => t.calibrationScore < 0.3 && t.practiceCount >= 3 && t.masteryState !== "MASTERED",
  );
  const underconfident = (topicMastery ?? []).filter(
    (t) => t.calibrationScore > 0.8 && t.masteryState === "STRONG",
  );
  const improving = (topicMastery ?? []).filter((t) => t.improvementTrend > 0.05);
  const declining = (topicMastery ?? []).filter((t) => t.improvementTrend < -0.05);

  const hasContent =
    confidenceInsights ||
    overconfident.length > 0 ||
    underconfident.length > 0 ||
    improving.length > 0 ||
    declining.length > 0 ||
    weakAreas.length > 0;

  if (!hasContent) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Insights"
          description="What your performance reveals about how you learn."
        />
        <Card>
          <CardContent>
            <EmptyState
              icon={Brain}
              title="Insights coming soon"
              description="As you complete more practice and assessments, MasterAlp will surface confidence patterns, trends, and personalized recommendations here."
              bordered
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Insights"
        description="What your performance reveals about how you learn."
      />

      {/* Confidence calibration — the big one */}
      {confidenceInsights && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-info/10">
                <Brain className="h-4 w-4 text-info" />
              </div>
              <CardTitle className="font-semibold">Confidence calibration</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <ConfidenceInsightsCard {...confidenceInsights} hideHeader />
          </CardContent>
        </Card>
      )}

      {/* Confidence mismatches */}
      {(overconfident.length > 0 || underconfident.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {overconfident.length > 0 && (
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-destructive/10">
                      <AlertTriangle className="h-4 w-4 text-destructive" />
                    </div>
                    <CardTitle className="font-semibold">Overconfident</CardTitle>
                  </div>
                  <Badge variant="secondary" className="text-[10px] tabular-nums">
                    {overconfident.length}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground mb-4">
                  You feel sure about these — but your accuracy says otherwise. These are the
                  most common source of careless errors.
                </p>
                <ul className="space-y-2">
                  {overconfident.slice(0, 5).map((t) => (
                    <TopicRow
                      key={`${t.courseId}-${t.topicName}`}
                      name={t.topicName}
                      score={t.readinessScore}
                      tone="destructive"
                    />
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {underconfident.length > 0 && (
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-success/10">
                      <CheckCircle2 className="h-4 w-4 text-success" />
                    </div>
                    <CardTitle className="font-semibold">Underconfident</CardTitle>
                  </div>
                  <Badge variant="secondary" className="text-[10px] tabular-nums">
                    {underconfident.length}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground mb-4">
                  You&rsquo;re doing better than you think. Trust your preparation on these
                  topics — they&rsquo;re ready for the next level.
                </p>
                <ul className="space-y-2">
                  {underconfident.slice(0, 5).map((t) => (
                    <TopicRow
                      key={`${t.courseId}-${t.topicName}`}
                      name={t.topicName}
                      score={t.readinessScore}
                      tone="success"
                    />
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Trend analysis */}
      {(improving.length > 0 || declining.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {improving.length > 0 && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-success/10">
                    <TrendingUp className="h-4 w-4 text-success" />
                  </div>
                  <CardTitle className="font-semibold">Improving</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {improving.slice(0, 5).map((t) => (
                    <li
                      key={`${t.courseId}-${t.topicName}`}
                      className="flex items-center gap-2 text-sm"
                    >
                      <TrendingUp className="h-3 w-3 text-success shrink-0" />
                      <span className="flex-1 truncate">{t.topicName}</span>
                      <span className="text-xs text-success tabular-nums">
                        +{Math.round(t.improvementTrend * 100)}%
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {declining.length > 0 && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-destructive/10">
                    <TrendingDown className="h-4 w-4 text-destructive" />
                  </div>
                  <CardTitle className="font-semibold">Slipping</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground mb-3">
                  These topics need attention to prevent further decline.
                </p>
                <ul className="space-y-2">
                  {declining.slice(0, 5).map((t) => (
                    <li
                      key={`${t.courseId}-${t.topicName}`}
                      className="flex items-center gap-2 text-sm"
                    >
                      <TrendingDown className="h-3 w-3 text-destructive shrink-0" />
                      <span className="flex-1 truncate">{t.topicName}</span>
                      <span className="text-xs text-destructive tabular-nums">
                        {Math.round(t.improvementTrend * 100)}%
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Study recommendations */}
      {weakAreas.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-warning/10">
                <Lightbulb className="h-4 w-4 text-warning" />
              </div>
              <CardTitle className="font-semibold">Study recommendations</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3">
              {weakAreas.slice(0, 5).map((area, i) => (
                <li
                  key={`${area.courseId}-${area.name}-${i}`}
                  className="rounded-lg border p-3"
                >
                  <div className="flex items-center gap-2 mb-1.5">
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
                  <p className="text-xs text-muted-foreground leading-relaxed">{area.reason}</p>
                  {area.confidenceSignal && (
                    <p className="text-xs text-warning mt-1.5 flex items-center gap-1">
                      <Brain className="h-3 w-3" />
                      {area.confidenceSignal}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function TopicRow({
  name,
  score,
  tone,
}: {
  name: string;
  score: number;
  tone: "destructive" | "success";
}) {
  return (
    <li className="flex items-center gap-2 text-sm">
      <div
        className={`h-1.5 w-1.5 rounded-full ${
          tone === "destructive" ? "bg-destructive" : "bg-success"
        }`}
      />
      <span className="flex-1 truncate">{name}</span>
      <span className="text-xs text-muted-foreground tabular-nums">
        {Math.round(score)}%
      </span>
    </li>
  );
}
