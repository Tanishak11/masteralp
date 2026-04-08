"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendingUp, TrendingDown, Minus, Flame } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  readinessScore: number;
  readinessLabel: string;
  overallTrend: "improving" | "declining" | "stable";
  improvementVelocity: number;
  calibrationScore: number | null;
  streakDays: number;
  weeklyActivity: { label: string; completed: number; total: number; isToday: boolean }[];
}

export function LearningPulse({
  readinessScore,
  readinessLabel,
  overallTrend,
  improvementVelocity,
  calibrationScore,
  streakDays,
  weeklyActivity,
}: Props) {
  const TrendIcon =
    overallTrend === "improving"
      ? TrendingUp
      : overallTrend === "declining"
      ? TrendingDown
      : Minus;
  const trendTone =
    overallTrend === "improving"
      ? "text-success"
      : overallTrend === "declining"
      ? "text-destructive"
      : "text-muted-foreground";

  // Format velocity for display
  const velocityLabel =
    Math.abs(improvementVelocity) < 0.5
      ? "steady"
      : improvementVelocity > 0
      ? `+${improvementVelocity.toFixed(1)} pts/wk`
      : `${improvementVelocity.toFixed(1)} pts/wk`;

  // Max for normalization
  const maxBar = Math.max(1, ...weeklyActivity.map((d) => d.completed));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-semibold">How you&rsquo;re learning</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Readiness — the headline metric */}
        <div>
          <div className="flex items-baseline justify-between mb-1.5">
            <span className="text-xs text-muted-foreground">Readiness</span>
            <span className="text-xs font-medium text-muted-foreground">
              {readinessLabel.replaceAll("_", " ").toLowerCase()}
            </span>
          </div>
          <div className="flex items-end gap-2 mb-2">
            <span className="text-3xl font-semibold tracking-tight tabular-nums">
              {Math.round(readinessScore)}
              <span className="text-base text-muted-foreground font-normal">%</span>
            </span>
            <span className={cn("inline-flex items-center gap-1 pb-1.5 text-xs font-medium", trendTone)}>
              <TrendIcon className="h-3.5 w-3.5" />
              {velocityLabel}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${Math.min(100, Math.max(0, readinessScore))}%` }}
            />
          </div>
        </div>

        {/* Secondary metrics */}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground mb-0.5">Calibration</dt>
            <dd className="font-medium tabular-nums">
              {calibrationScore !== null
                ? `${Math.round(calibrationScore * 100)}%`
                : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground mb-0.5">Streak</dt>
            <dd className="font-medium tabular-nums inline-flex items-center gap-1">
              {streakDays > 0 && <Flame className="h-3.5 w-3.5 text-warning" />}
              {streakDays > 0 ? `${streakDays} days` : "—"}
            </dd>
          </div>
        </dl>

        {/* Tiny weekly bars */}
        {weeklyActivity.length > 0 && (
          <div>
            <div className="text-xs text-muted-foreground mb-2">This week</div>
            <div className="flex items-end gap-1 h-10">
              {weeklyActivity.map((d) => {
                const heightPct = d.completed > 0 ? (d.completed / maxBar) * 100 : 6;
                return (
                  <div
                    key={d.label}
                    className="flex-1 flex flex-col items-center gap-1"
                    title={`${d.label}: ${d.completed} completed`}
                  >
                    <div
                      className={cn(
                        "w-full rounded-sm transition-colors",
                        d.completed > 0 ? "bg-primary/60" : "bg-muted",
                        d.isToday && "ring-1 ring-primary",
                      )}
                      style={{ height: `${heightPct}%`, minHeight: "4px" }}
                    />
                    <span className="text-[9px] text-muted-foreground">
                      {d.label.slice(0, 1)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
