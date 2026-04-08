"use client";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Trophy,
  CheckCircle2,
  Award,
  Flame,
  Star,
} from "lucide-react";

interface DayActivity {
  label: string;
  completed: number;
  total: number;
  isToday: boolean;
}

interface RecentWin {
  title: string;
  description: string;
  date: string;
  type: "mission_completed" | "mastery_improved" | "streak_milestone" | "badge_earned";
}

interface ProgressMomentumProps {
  overallTrend: "improving" | "declining" | "stable";
  improvementVelocity: number;
  recentWins: RecentWin[];
  weeklyActivity: DayActivity[];
  missionsCompletedThisWeek: number;
  streakMessage: string;
  streakDays: number;
  hideHeader?: boolean;
}

const TREND_CONFIG = {
  improving: {
    icon: TrendingUp,
    label: "Improving",
    color: "text-emerald-600 dark:text-emerald-400",
    bg: "bg-emerald-50 dark:bg-emerald-950/50",
    message: "You're making real progress",
  },
  declining: {
    icon: TrendingDown,
    label: "Needs attention",
    color: "text-amber-600 dark:text-amber-400",
    bg: "bg-amber-50 dark:bg-amber-950/50",
    message: "Some areas need more focus",
  },
  stable: {
    icon: Minus,
    label: "Steady",
    color: "text-blue-600 dark:text-blue-400",
    bg: "bg-blue-50 dark:bg-blue-950/50",
    message: "Maintaining your progress",
  },
};

const WIN_ICONS = {
  mission_completed: CheckCircle2,
  mastery_improved: Star,
  streak_milestone: Flame,
  badge_earned: Award,
};

export function ProgressMomentum({
  overallTrend,
  improvementVelocity,
  recentWins,
  weeklyActivity,
  missionsCompletedThisWeek,
  streakMessage,
  streakDays,
  hideHeader,
}: ProgressMomentumProps) {
  const trend = TREND_CONFIG[overallTrend];
  const TrendIcon = trend.icon;

  return (
    <div className="space-y-4">
      {!hideHeader && (
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold">Progress & Momentum</h3>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Trend + Streak */}
        <Card>
          <CardContent className="py-4 space-y-3">
            <div className={cn("flex items-center gap-2 rounded-lg px-3 py-2", trend.bg)}>
              <TrendIcon className={cn("h-4 w-4", trend.color)} />
              <div>
                <p className={cn("text-xs font-semibold", trend.color)}>{trend.label}</p>
                <p className="text-[10px] text-muted-foreground">{trend.message}</p>
              </div>
              {improvementVelocity !== 0 && (
                <span className={cn("ml-auto text-xs font-bold tabular-nums", trend.color)}>
                  {improvementVelocity > 0 ? "+" : ""}{improvementVelocity.toFixed(1)}%/wk
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              {streakDays > 0 && (
                <div className="flex items-center gap-1.5">
                  <Flame className="h-4 w-4 text-orange-500" />
                  <span className="text-sm font-bold tabular-nums">{streakDays}</span>
                  <span className="text-xs text-muted-foreground">day streak</span>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                <span className="text-sm font-bold tabular-nums">{missionsCompletedThisWeek}</span>
                <span className="text-xs text-muted-foreground">this week</span>
              </div>
            </div>

            {streakMessage && (
              <p className="text-xs text-muted-foreground">{streakMessage}</p>
            )}
          </CardContent>
        </Card>

        {/* Weekly Activity */}
        <Card>
          <CardContent className="py-4">
            <p className="text-xs font-medium text-muted-foreground mb-3">This Week</p>
            <div className="flex items-end gap-1.5 h-20">
              {weeklyActivity.map((day) => {
                const pct = day.total > 0 ? (day.completed / day.total) * 100 : 0;
                const isDone = day.completed === day.total && day.total > 0;
                const barHeight = day.total > 0 ? Math.max(8, pct) : 4;

                return (
                  <div key={day.label} className="flex-1 flex flex-col items-center gap-1">
                    <div className="w-full flex flex-col items-center justify-end h-16">
                      <div
                        className={cn(
                          "w-full max-w-6 rounded-t-sm transition-all",
                          isDone ? "bg-emerald-500" :
                          day.isToday ? "bg-primary" :
                          day.total > 0 ? "bg-zinc-300 dark:bg-zinc-600" :
                          "bg-zinc-100 dark:bg-zinc-800"
                        )}
                        style={{ height: `${barHeight}%` }}
                      />
                    </div>
                    <span className={cn(
                      "text-[10px]",
                      day.isToday ? "font-semibold text-foreground" : "text-muted-foreground"
                    )}>
                      {day.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Wins */}
      {recentWins.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
            <Trophy className="h-3.5 w-3.5 text-amber-500" />
            Recent Wins
          </p>
          <div className="flex flex-wrap gap-2">
            {recentWins.map((win, i) => {
              const WinIcon = WIN_ICONS[win.type] ?? CheckCircle2;
              const timeAgo = getTimeAgo(win.date);

              return (
                <div
                  key={i}
                  className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2"
                >
                  <WinIcon className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">{win.title}</p>
                    <p className="text-[10px] text-muted-foreground">{timeAgo}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function getTimeAgo(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffHours < 1) return "Just now";
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
