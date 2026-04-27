"use client";

import { cn } from "@/lib/utils";

export type MemoryTypeFilterValue =
  | "ALL"
  | "MISCONCEPTION"
  | "PREFERENCE"
  | "GOAL"
  | "FACT"
  | "BEHAVIOR";

const OPTIONS: { value: MemoryTypeFilterValue; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "MISCONCEPTION", label: "Misconceptions" },
  { value: "PREFERENCE", label: "Preferences" },
  { value: "BEHAVIOR", label: "Behavior" },
  { value: "GOAL", label: "Goals" },
  { value: "FACT", label: "Facts" },
];

interface Props {
  value: MemoryTypeFilterValue;
  onChange: (value: MemoryTypeFilterValue) => void;
  /// Counts per type — used for the badge on each pill so the user can see at
  /// a glance whether a given type has any entries before clicking.
  counts: Partial<Record<MemoryTypeFilterValue, number>>;
}

/**
 * Pill-style filter row above the memory list. Clicking a pill scopes the
 * panel to one type. Counts are read from the parent's full unfiltered set so
 * they don't disappear when a filter is applied.
 */
export function MemoryTypeFilter({ value, onChange, counts }: Props) {
  return (
    <div
      role="radiogroup"
      aria-label="Filter memories by type"
      className="flex flex-wrap items-center gap-1.5"
    >
      {OPTIONS.map((opt) => {
        const count = counts[opt.value] ?? 0;
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium ring-1 transition-colors",
              active
                ? "bg-foreground/15 text-foreground ring-foreground/20"
                : "bg-foreground/5 text-foreground/70 ring-foreground/10 hover:bg-foreground/10",
            )}
          >
            {opt.label}
            <span
              className={cn(
                "tabular-nums text-[10px]",
                active ? "text-foreground/60" : "text-foreground/40",
              )}
            >
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
