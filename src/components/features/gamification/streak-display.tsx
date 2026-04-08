"use client";

import { cn } from "@/lib/utils";
import { Flame, Target, Brain, BookOpen, RotateCcw } from "lucide-react";

const STREAK_CONFIG: Record<
  string,
  { icon: typeof Flame; label: string; color: string }
> = {
  DAILY_STUDY: {
    icon: Flame,
    label: "Daily Study",
    color: "text-orange-500",
  },
  WEAK_TOPIC_IMPROVEMENT: {
    icon: Target,
    label: "Improvement",
    color: "text-emerald-500",
  },
  CALIBRATION: {
    icon: Brain,
    label: "Calibration",
    color: "text-blue-500",
  },
  PRACTICE_COMPLETION: {
    icon: BookOpen,
    label: "Practice",
    color: "text-violet-500",
  },
  RETAKE_PREP: {
    icon: RotateCcw,
    label: "Retake Prep",
    color: "text-rose-500",
  },
};

interface StreakData {
  type: string;
  current: number;
  longest: number;
}

export function StreakDisplay({
  streaks,
  className,
}: {
  streaks: StreakData[];
  className?: string;
}) {
  if (streaks.length === 0) return null;

  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {streaks.map((streak) => {
        const config =
          STREAK_CONFIG[streak.type] ?? STREAK_CONFIG.DAILY_STUDY;
        const Icon = config.icon;
        return (
          <div
            key={streak.type}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-2.5 py-1",
              streak.current > 0
                ? "border-orange-200 bg-orange-50 dark:border-orange-800 dark:bg-orange-950"
                : "border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900"
            )}
          >
            <Icon
              className={cn(
                "h-3 w-3",
                streak.current > 0 ? config.color : "text-zinc-400"
              )}
            />
            <span
              className={cn(
                "text-xs font-semibold tabular-nums",
                streak.current > 0
                  ? "text-foreground"
                  : "text-muted-foreground"
              )}
            >
              {streak.current}
            </span>
            <span className="text-[10px] text-muted-foreground">
              {config.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
