"use client";

import { cn } from "@/lib/utils";

const LEVELS = [
  {
    value: 1,
    label: "Guessing",
    shortLabel: "1",
    color: "border-muted-foreground/20 text-muted-foreground hover:border-muted-foreground/40 hover:bg-muted/50",
    activeColor: "border-slate-500 bg-slate-200 text-slate-900 ring-slate-500/60 dark:border-slate-400 dark:bg-slate-700 dark:text-slate-50 dark:ring-slate-400/60",
  },
  {
    value: 2,
    label: "Not sure",
    shortLabel: "2",
    color: "border-warning/60 text-warning/80 hover:border-amber-300 hover:bg-warning/10 dark:border-amber-800/60 dark:text-amber-400 dark:hover:bg-amber-950/50",
    activeColor: "border-amber-500 bg-amber-100 text-amber-900 ring-amber-500/60 dark:border-amber-400 dark:bg-amber-900/70 dark:text-amber-100 dark:ring-amber-400/60",
  },
  {
    value: 3,
    label: "Somewhat",
    shortLabel: "3",
    color: "border-info/60 text-info/80 hover:border-blue-300 hover:bg-info/10 dark:border-blue-800/60 dark:text-blue-400 dark:hover:bg-blue-950/50",
    activeColor: "border-blue-500 bg-blue-100 text-blue-900 ring-blue-500/60 dark:border-blue-400 dark:bg-blue-900/70 dark:text-blue-100 dark:ring-blue-400/60",
  },
  {
    value: 4,
    label: "Confident",
    shortLabel: "4",
    color: "border-success/60 text-success/80 hover:border-emerald-300 hover:bg-success/10 dark:border-emerald-800/60 dark:text-emerald-400 dark:hover:bg-emerald-950/50",
    activeColor: "border-emerald-500 bg-emerald-100 text-emerald-900 ring-emerald-500/60 dark:border-emerald-400 dark:bg-emerald-900/70 dark:text-emerald-100 dark:ring-emerald-400/60",
  },
  {
    value: 5,
    label: "Very confident",
    shortLabel: "5",
    color: "border-violet-200/60 text-violet-600/80 hover:border-violet-300 hover:bg-violet-50 dark:border-violet-800/60 dark:text-violet-400 dark:hover:bg-violet-950/50",
    activeColor: "border-violet-500 bg-violet-100 text-violet-900 ring-violet-500/60 dark:border-violet-400 dark:bg-violet-900/70 dark:text-violet-100 dark:ring-violet-400/60",
  },
] as const;

interface ConfidenceInputProps {
  value: number | null;
  onChange: (value: number) => void;
  className?: string;
  compact?: boolean;
}

export function ConfidenceInput({
  value,
  onChange,
  className,
  compact = false,
}: ConfidenceInputProps) {
  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center gap-2">
        <p className="text-xs font-medium text-muted-foreground">
          How confident are you in this answer?
        </p>
        {value != null && (
          <span className="text-[11px] text-muted-foreground/70">
            {LEVELS.find((l) => l.value === value)?.label}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Confidence level">
        {LEVELS.map((level) => {
          const isActive = value === level.value;
          return (
            <button
              key={level.value}
              type="button"
              role="radio"
              aria-checked={isActive}
              aria-pressed={isActive}
              aria-label={level.label}
              onClick={() => onChange(level.value)}
              className={cn(
                "rounded-lg border transition-all duration-150 cursor-pointer",
                compact
                  ? "px-2.5 py-1 text-[11px]"
                  : "px-3.5 py-1.5 text-xs",
                isActive
                  ? cn(
                      level.activeColor,
                      "font-semibold ring-2 ring-offset-2 ring-offset-background shadow-sm scale-105",
                    )
                  : cn(level.color, "font-medium"),
              )}
            >
              {compact ? level.shortLabel : level.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ConfidenceLabel({ value }: { value: number }) {
  const level = LEVELS.find((l) => l.value === value);
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-medium",
        level?.activeColor ?? "bg-muted text-muted-foreground border-border"
      )}
    >
      {level?.label ?? `${value}/5`}
    </span>
  );
}
