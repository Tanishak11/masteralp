"use client";

import { cn } from "@/lib/utils";
import { Flame } from "lucide-react";

interface StreakBadgeProps {
  streak: number;
  className?: string;
}

export function StreakBadge({ streak, className }: StreakBadgeProps) {
  if (streak === 0) {
    return (
      <div className={cn("flex items-center gap-1.5 text-sm text-muted-foreground", className)}>
        <Flame className="h-4 w-4" />
        <span>Start a streak</span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold transition-colors",
        streak >= 7
          ? "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-800 dark:bg-orange-950 dark:text-orange-300"
          : streak >= 3
          ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300"
          : "border-border bg-muted text-foreground",
        className
      )}
    >
      <Flame className={cn("h-3.5 w-3.5", streak >= 3 ? "text-orange-500" : "text-muted-foreground")} />
      <span className="tabular-nums">{streak}d</span>
    </div>
  );
}
