"use client";

import { cn } from "@/lib/utils";

interface DayProgress {
  label: string;
  completed: number;
  total: number;
  isToday: boolean;
}

interface WeeklyProgressProps {
  days: DayProgress[];
  className?: string;
}

export function WeeklyProgress({ days, className }: WeeklyProgressProps) {
  return (
    <div className={cn("space-y-2", className)}>
      <h3 className="text-sm font-medium">This week</h3>
      <div className="space-y-1.5">
        {days.map((day) => {
          const pct = day.total > 0 ? (day.completed / day.total) * 100 : 0;
          const isDone = day.completed === day.total && day.total > 0;
          return (
            <div key={day.label} className="flex items-center gap-3">
              <span
                className={cn(
                  "w-8 text-xs font-medium",
                  day.isToday
                    ? "text-foreground"
                    : "text-muted-foreground"
                )}
              >
                {day.label}
              </span>
              <div className="flex-1">
                <div className="h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      isDone
                        ? "bg-emerald-500"
                        : day.isToday
                          ? "bg-primary"
                          : "bg-zinc-300"
                    )}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
              <span className="w-16 text-right text-xs text-muted-foreground">
                {day.completed}/{day.total}
                {isDone && " \u2713"}
                {day.isToday && !isDone && " \u2190"}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
