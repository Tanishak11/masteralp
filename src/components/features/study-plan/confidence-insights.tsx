"use client";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Brain, AlertTriangle, TrendingDown, CheckCircle2 } from "lucide-react";

interface ConfidenceInsightsProps {
  calibrationScore: number;
  totalResponses: number;
  overconfidentTopics: string[];
  underconfidentTopics: string[];
  wellCalibratedCount: number;
  message: string;
  recommendation: string;
  hideHeader?: boolean;
}

export function ConfidenceInsightsCard({
  calibrationScore,
  overconfidentTopics,
  underconfidentTopics,
  message,
  recommendation,
  hideHeader,
}: ConfidenceInsightsProps) {
  const isGood = calibrationScore > 0.6;
  const isWarning = overconfidentTopics.length > 0;

  return (
    <Card className={cn(
      "overflow-hidden",
      isWarning && "border-warning/50 dark:border-amber-800/50"
    )}>
      <CardContent className="space-y-3">
        {!hideHeader && (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Brain className={cn(
                "h-4 w-4",
                isGood ? "text-info" : "text-warning"
              )} />
              <h3 className="text-sm font-semibold">Confidence Calibration</h3>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={cn(
                "text-sm font-bold tabular-nums",
                isGood ? "text-success dark:text-emerald-400" : "text-warning dark:text-amber-400"
              )}>
                {Math.round(calibrationScore * 100)}%
              </span>
              <span className="text-[10px] text-muted-foreground">accuracy</span>
            </div>
          </div>
        )}

        <p className="text-sm text-muted-foreground leading-relaxed">{message}</p>

        {overconfidentTopics.length > 0 && (
          <div className="rounded-lg bg-warning/10 dark:bg-amber-950/30 border border-warning/50 dark:border-amber-800/50 p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-warning dark:text-amber-300">
              <AlertTriangle className="h-4 w-4" />
              Watch for overconfidence
            </div>
            <div className="flex flex-wrap gap-1.5">
              {overconfidentTopics.map((topic) => (
                <span
                  key={topic}
                  className="rounded-full bg-warning/10 dark:bg-amber-900/50 px-2 py-0.5 text-[10px] font-medium text-warning dark:text-amber-300"
                >
                  {topic}
                </span>
              ))}
            </div>
          </div>
        )}

        {underconfidentTopics.length > 0 && (
          <div className="rounded-lg bg-info/10 dark:bg-blue-950/30 border border-info/50 dark:border-blue-800/50 p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-info dark:text-blue-300">
              <TrendingDown className="h-4 w-4" />
              You know more than you think
            </div>
            <div className="flex flex-wrap gap-1.5">
              {underconfidentTopics.map((topic) => (
                <span
                  key={topic}
                  className="rounded-full bg-info/10 dark:bg-blue-900/50 px-2 py-0.5 text-[10px] font-medium text-info dark:text-blue-300"
                >
                  {topic}
                </span>
              ))}
            </div>
          </div>
        )}

        {overconfidentTopics.length === 0 && underconfidentTopics.length === 0 && (
          <div className="flex items-center gap-2 rounded-lg bg-success/10 dark:bg-emerald-950/30 border border-success/50 dark:border-emerald-800/50 p-3">
            <CheckCircle2 className="h-4 w-4 text-success dark:text-emerald-400 shrink-0" />
            <p className="text-xs text-success dark:text-emerald-300">
              Well calibrated — your confidence matches your knowledge
            </p>
          </div>
        )}

        <p className="text-xs text-muted-foreground italic">{recommendation}</p>
      </CardContent>
    </Card>
  );
}
