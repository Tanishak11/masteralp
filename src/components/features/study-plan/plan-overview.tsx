"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ReadinessIndicator } from "./readiness-indicator";
import { MaterialSummary } from "./source-badge";
import { StreakBadge } from "./streak-badge";
import { BookOpen, Target, Zap, Clock, TrendingUp } from "lucide-react";

interface PlanOverviewProps {
  courseCode: string;
  courseTitle: string;
  overview: string | null;
  readinessScore: number;
  readinessLevel: string;
  progressState: string | null;
  materialContext: {
    sources?: { title: string; role: string }[];
    coverageLevel?: string;
    sourceCount?: number;
  } | null;
  assessmentContext: {
    assessmentTitle?: string;
    originalScore?: number;
    retakeEligible?: boolean;
  } | null;
  streak: number;
  totalMissions: number;
  completedMissions: number;
  totalEstimatedMinutes: number;
  misconceptionCount: number;
  gapCount: number;
  version: number;
}

const PROGRESS_LABELS: Record<string, { label: string; color: string }> = {
  BASELINE_ESTABLISHED: { label: "Starting point captured", color: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300" },
  GAPS_IDENTIFIED: { label: "Focus areas identified", color: "bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300" },
  FOCUSED_PRACTICE: { label: "Working through plan", color: "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300" },
  PROGRESS_SHOWING: { label: "Improvement confirmed", color: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300" },
  OUTCOME_CONFIRMED: { label: "Mastery achieved", color: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300" },
};

export function PlanOverview({
  courseCode,
  courseTitle,
  overview,
  readinessScore,
  readinessLevel,
  progressState,
  materialContext,
  assessmentContext,
  streak,
  totalMissions,
  completedMissions,
  totalEstimatedMinutes,
  misconceptionCount,
  gapCount,
  version,
}: PlanOverviewProps) {
  const progress = progressState ? PROGRESS_LABELS[progressState] : null;

  return (
    <Card className="border-primary/20 bg-gradient-to-br from-primary/[0.02] to-transparent overflow-hidden">
      <CardContent className="p-6">
        <div className="flex flex-col md:flex-row md:items-start gap-6">
          {/* Left: info */}
          <div className="flex-1 min-w-0 space-y-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-semibold">
                  {courseCode} · {courseTitle}
                </h2>
                <StreakBadge streak={streak} />
              </div>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                {progress && (
                  <Badge className={`text-xs font-normal ${progress.color}`}>
                    {progress.label}
                  </Badge>
                )}
                <span className="text-xs text-muted-foreground">
                  v{version} · {completedMissions}/{totalMissions} topics complete
                </span>
              </div>
            </div>

            {overview && (
              <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">
                {overview}
              </p>
            )}

            {/* Stats row */}
            <div className="flex items-center gap-4 flex-wrap text-xs text-muted-foreground">
              {misconceptionCount > 0 && (
                <span className="flex items-center gap-1 text-red-600">
                  <Zap className="h-3.5 w-3.5" />
                  {misconceptionCount} misconception{misconceptionCount !== 1 ? "s" : ""}
                </span>
              )}
              {gapCount > 0 && (
                <span className="flex items-center gap-1 text-amber-600">
                  <Target className="h-3.5 w-3.5" />
                  {gapCount} gap{gapCount !== 1 ? "s" : ""}
                </span>
              )}
              {totalEstimatedMinutes > 0 && (
                <span className="flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  ~{Math.round(totalEstimatedMinutes / 60)}h {totalEstimatedMinutes % 60}m total
                </span>
              )}
              <span className="flex items-center gap-1">
                <BookOpen className="h-3.5 w-3.5" />
                {totalMissions} topic{totalMissions !== 1 ? "s" : ""}
              </span>
            </div>

            {/* Material attribution */}
            {materialContext?.sources && materialContext.sources.length > 0 && (
              <MaterialSummary
                sources={materialContext.sources}
                coverageLevel={materialContext.coverageLevel}
              />
            )}

            {/* Retake target */}
            {assessmentContext?.retakeEligible && assessmentContext.assessmentTitle && (
              <div className="flex items-center gap-2 rounded-lg bg-violet-50 dark:bg-violet-950 border border-violet-200 dark:border-violet-800 px-3 py-2 text-sm">
                <TrendingUp className="h-4 w-4 text-violet-600 shrink-0" />
                <span className="text-violet-700 dark:text-violet-300">
                  Preparing for retake: <strong>{assessmentContext.assessmentTitle}</strong>
                  {assessmentContext.originalScore != null && (
                    <> · Original score: {Math.round(assessmentContext.originalScore)}%</>
                  )}
                </span>
              </div>
            )}
          </div>

          {/* Right: readiness ring */}
          <div className="shrink-0 flex flex-col items-center">
            <ReadinessIndicator
              score={readinessScore ?? 0}
              level={readinessLevel ?? "NOT_STARTED"}
              size="lg"
            />
            <span className="mt-1 text-[10px] text-muted-foreground uppercase tracking-wider">
              Readiness
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
