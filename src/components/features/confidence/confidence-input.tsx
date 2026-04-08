"use client";

import { cn } from "@/lib/utils";

const LEVELS = [
  {
    value: 1,
    label: "Guessing",
    shortLabel: "1",
    color: "border-muted-foreground/20 text-muted-foreground hover:border-muted-foreground/40 hover:bg-muted/50",
    activeColor: "border-slate-400 bg-slate-100 text-slate-800 ring-1 ring-slate-400/50 dark:border-slate-500 dark:bg-slate-800 dark:text-slate-200",
  },
  {
    value: 2,
    label: "Not sure",
    shortLabel: "2",
    color: "border-amber-200/60 text-amber-600/80 hover:border-amber-300 hover:bg-amber-50 dark:border-amber-800/60 dark:text-amber-400 dark:hover:bg-amber-950/50",
    activeColor: "border-amber-400 bg-amber-50 text-amber-700 ring-1 ring-amber-400/50 dark:border-amber-500 dark:bg-amber-900/60 dark:text-amber-200",
  },
  {
    value: 3,
    label: "Somewhat",
    shortLabel: "3",
    color: "border-blue-200/60 text-blue-600/80 hover:border-blue-300 hover:bg-blue-50 dark:border-blue-800/60 dark:text-blue-400 dark:hover:bg-blue-950/50",
    activeColor: "border-blue-400 bg-blue-50 text-blue-700 ring-1 ring-blue-400/50 dark:border-blue-500 dark:bg-blue-900/60 dark:text-blue-200",
  },
  {
    value: 4,
    label: "Confident",
    shortLabel: "4",
    color: "border-emerald-200/60 text-emerald-600/80 hover:border-emerald-300 hover:bg-emerald-50 dark:border-emerald-800/60 dark:text-emerald-400 dark:hover:bg-emerald-950/50",
    activeColor: "border-emerald-400 bg-emerald-50 text-emerald-700 ring-1 ring-emerald-400/50 dark:border-emerald-500 dark:bg-emerald-900/60 dark:text-emerald-200",
  },
  {
    value: 5,
    label: "Very confident",
    shortLabel: "5",
    color: "border-violet-200/60 text-violet-600/80 hover:border-violet-300 hover:bg-violet-50 dark:border-violet-800/60 dark:text-violet-400 dark:hover:bg-violet-950/50",
    activeColor: "border-violet-400 bg-violet-50 text-violet-700 ring-1 ring-violet-400/50 dark:border-violet-500 dark:bg-violet-900/60 dark:text-violet-200",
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
              aria-label={level.label}
              onClick={() => onChange(level.value)}
              className={cn(
                "rounded-lg border transition-all duration-150 font-medium cursor-pointer",
                compact
                  ? "px-2.5 py-1 text-[11px]"
                  : "px-3.5 py-1.5 text-xs",
                isActive ? level.activeColor : level.color,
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
