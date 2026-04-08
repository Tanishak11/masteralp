"use client";

import { cn } from "@/lib/utils";
import { Sparkles, TrendingUp } from "lucide-react";

interface XpDisplayProps {
  totalXp: number;
  weeklyXp: number;
  level: number;
  className?: string;
  compact?: boolean;
}

export function XpDisplay({
  totalXp,
  weeklyXp,
  level,
  className,
  compact = false,
}: XpDisplayProps) {
  const nextLevelXp = level * 500;
  const currentLevelXp = (level - 1) * 500;
  const progress = Math.min(
    100,
    ((totalXp - currentLevelXp) / (nextLevelXp - currentLevelXp)) * 100
  );

  if (compact) {
    return (
      <div
        className={cn(
          "flex items-center gap-1.5 rounded-full bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 px-2.5 py-1",
          className
        )}
      >
        <Sparkles className="h-3 w-3 text-amber-500" />
        <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
          {totalXp} XP
        </span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "rounded-xl border border-amber-200 dark:border-amber-800 bg-gradient-to-br from-amber-50 to-orange-50/50 dark:from-amber-950 dark:to-orange-950/50 p-4",
        className
      )}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-900">
            <Sparkles className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div>
            <p className="text-sm font-semibold">Level {level}</p>
            <p className="text-[11px] text-muted-foreground">
              {totalXp} total XP
            </p>
          </div>
        </div>
        {weeklyXp > 0 && (
          <div className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
            <TrendingUp className="h-3 w-3" />
            +{weeklyXp} this week
          </div>
        )}
      </div>
      <div className="h-2 rounded-full bg-amber-100 dark:bg-amber-900 overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-400 transition-all duration-500"
          style={{ width: `${progress}%` }}
        />
      </div>
      <p className="mt-1 text-[10px] text-muted-foreground text-right">
        {totalXp - currentLevelXp}/{nextLevelXp - currentLevelXp} to Level{" "}
        {level + 1}
      </p>
    </div>
  );
}
