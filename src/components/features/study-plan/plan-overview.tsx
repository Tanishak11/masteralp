"use client";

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
  BASELINE_ESTABLISHED: { label: "Starting point captured", color: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300" },
  GAPS_IDENTIFIED: { label: "Focus areas identified", color: "bg-warning/10 text-warning" },
  FOCUSED_PRACTICE: { label: "Working through plan", color: "bg-info/10 text-info" },
  PROGRESS_SHOWING: { label: "Improvement confirmed", color: "bg-success/10 text-success" },
  OUTCOME_CONFIRMED: { label: "Mastery achieved", color: "bg-success/10 text-success" },
};

export function PlanOverview({
  courseCode, courseTitle, overview, readinessScore, readinessLevel, progressState,
  materialContext, assessmentContext, streak, totalMissions, completedMissions,
  totalEstimatedMinutes, misconceptionCount, gapCount, version,
}: PlanOverviewProps) {
  const progress = progressState ? PROGRESS_LABELS[progressState] : null;

  return (
    <div className="masteralp-card overflow-hidden animate-in-up">
      {/* Gradient accent */}
      <div className="h-1 bg-gradient-to-r from-primary via-primary/60 to-transparent" />

      <div className="p-6">
        <div className="flex flex-col md:flex-row md:items-start gap-6">
          {/* Left: info */}
          <div className="flex-1 min-w-0 space-y-4">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-lg font-bold tracking-tight">
                  {courseCode} · {courseTitle}
                </h2>
                <StreakBadge streak={streak} />
              </div>
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                {progress && (
                  <Badge className={`text-[11px] font-semibold ${progress.color}`}>
                    {progress.label}
                  </Badge>
                )}
                <span className="text-[11px] text-muted-foreground font-medium">
                  v{version} · {completedMissions}/{totalMissions} complete
                </span>
              </div>
            </div>

            {overview && (
              <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">
                {overview}
              </p>
            )}

            {/* Stats */}
            <div className="flex items-center gap-5 flex-wrap text-xs">
              {misconceptionCount > 0 && (
                <span className="flex items-center gap-1.5 font-semibold text-destructive">
                  <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-destructive/10"><Zap className="h-3 w-3" /></div>
                  {misconceptionCount} misconception{misconceptionCount !== 1 ? "s" : ""}
                </span>
              )}
              {gapCount > 0 && (
                <span className="flex items-center gap-1.5 font-semibold text-warning">
                  <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-warning/10"><Target className="h-3 w-3" /></div>
                  {gapCount} gap{gapCount !== 1 ? "s" : ""}
                </span>
              )}
              {totalEstimatedMinutes > 0 && (
                <span className="flex items-center gap-1.5 text-muted-foreground font-medium">
                  <Clock className="h-3.5 w-3.5" />
                  ~{Math.round(totalEstimatedMinutes / 60)}h {totalEstimatedMinutes % 60}m
                </span>
              )}
              <span className="flex items-center gap-1.5 text-muted-foreground font-medium">
                <BookOpen className="h-3.5 w-3.5" />
                {totalMissions} topics
              </span>
            </div>

            {materialContext?.sources && materialContext.sources.length > 0 && (
              <MaterialSummary sources={materialContext.sources} coverageLevel={materialContext.coverageLevel} />
            )}

            {assessmentContext?.retakeEligible && assessmentContext.assessmentTitle && (
              <div className="flex items-center gap-2.5 rounded-xl bg-violet-50 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-800/50 px-4 py-3 text-sm">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-100 dark:bg-violet-900 shrink-0">
                  <TrendingUp className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                </div>
                <span className="text-violet-700 dark:text-violet-300">
                  Retake prep: <strong>{assessmentContext.assessmentTitle}</strong>
                  {assessmentContext.originalScore != null && <> · {Math.round(assessmentContext.originalScore)}%</>}
                </span>
              </div>
            )}
          </div>

          {/* Right: readiness ring */}
          <div className="shrink-0 flex flex-col items-center">
            <ReadinessIndicator score={readinessScore ?? 0} level={readinessLevel ?? "NOT_STARTED"} size="lg" />
          </div>
        </div>
      </div>
    </div>
  );
}
