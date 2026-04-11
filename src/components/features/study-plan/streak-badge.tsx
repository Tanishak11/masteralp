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
      <div className={cn("inline-flex items-center gap-1.5 rounded-full border border-border/50 bg-muted/30 px-2.5 py-1 text-xs font-medium text-muted-foreground", className)}>
        <Flame className="h-3 w-3" />
        <span>Start a streak</span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition-all",
        streak >= 7
          ? "border-orange-300/50 bg-gradient-to-r from-orange-50 to-amber-50 text-orange-600 shadow-sm shadow-orange-500/10 dark:border-orange-700 dark:from-orange-950 dark:to-amber-950 dark:text-orange-300"
          : streak >= 3
          ? "border-amber-300/50 bg-amber-50 text-amber-600 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300"
          : "border-border bg-muted/50 text-foreground",
        className
      )}
    >
      <Flame className={cn("h-3.5 w-3.5", streak >= 3 ? "text-orange-500" : "text-muted-foreground")} />
      <span className="tabular-nums">{streak} day{streak !== 1 ? "s" : ""}</span>
    </div>
  );
}
