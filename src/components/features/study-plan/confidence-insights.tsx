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
      isWarning && "border-amber-200/50 dark:border-amber-800/50"
    )}>
      <CardContent className="py-4 space-y-3">
        {!hideHeader && (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Brain className={cn(
                "h-4 w-4",
                isGood ? "text-blue-500" : "text-amber-500"
              )} />
              <h3 className="text-sm font-semibold">Confidence Calibration</h3>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={cn(
                "text-sm font-bold tabular-nums",
                isGood ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
              )}>
                {Math.round(calibrationScore * 100)}%
              </span>
              <span className="text-[10px] text-muted-foreground">accuracy</span>
            </div>
          </div>
        )}

        <p className="text-sm text-muted-foreground leading-relaxed">{message}</p>

        {overconfidentTopics.length > 0 && (
          <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200/50 dark:border-amber-800/50 p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              Watch for overconfidence
            </div>
            <div className="flex flex-wrap gap-1.5">
              {overconfidentTopics.map((topic) => (
                <span
                  key={topic}
                  className="rounded-full bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300"
                >
                  {topic}
                </span>
              ))}
            </div>
          </div>
        )}

        {underconfidentTopics.length > 0 && (
          <div className="rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200/50 dark:border-blue-800/50 p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-300">
              <TrendingDown className="h-3.5 w-3.5" />
              You know more than you think
            </div>
            <div className="flex flex-wrap gap-1.5">
              {underconfidentTopics.map((topic) => (
                <span
                  key={topic}
                  className="rounded-full bg-blue-100 dark:bg-blue-900/50 px-2 py-0.5 text-[10px] font-medium text-blue-700 dark:text-blue-300"
                >
                  {topic}
                </span>
              ))}
            </div>
          </div>
        )}

        {overconfidentTopics.length === 0 && underconfidentTopics.length === 0 && (
          <div className="flex items-center gap-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/50 dark:border-emerald-800/50 p-3">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <p className="text-xs text-emerald-700 dark:text-emerald-300">
              Well calibrated — your confidence matches your knowledge
            </p>
          </div>
        )}

        <p className="text-xs text-muted-foreground italic">{recommendation}</p>
      </CardContent>
    </Card>
  );
}
