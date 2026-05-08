"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Search, Filter } from "lucide-react";
import { Input } from "@/components/ui/input";

/**
 * UX Wave 2 — filter chip row + search input for the Memory page.
 *
 * Pure UI. State lifted to the parent so the listing re-filters on
 * change. Filter values: "all" | the AgentMemoryType enum values.
 */

export type MemoryFilter = "all" | "MISCONCEPTION" | "PREFERENCE" | "GOAL" | "FACT" | "BEHAVIOR";

const FILTERS: Array<{ value: MemoryFilter; label: string }> = [
  { value: "all",            label: "All" },
  { value: "MISCONCEPTION",  label: "Misconceptions" },
  { value: "PREFERENCE",     label: "Preferences" },
  { value: "GOAL",           label: "Goals" },
  { value: "FACT",           label: "Facts" },
  { value: "BEHAVIOR",       label: "Behaviors" },
];

type Props = {
  filter: MemoryFilter;
  onFilterChange: (next: MemoryFilter) => void;
  query: string;
  onQueryChange: (next: string) => void;
  counts: Partial<Record<MemoryFilter, number>>;
};

export function MemoryFilters({ filter, onFilterChange, query, onQueryChange, counts }: Props) {
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
        <Input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search memories…"
          className="pl-9 rounded-pill border-border bg-card shadow-depth-1 focus-visible:ring-momentum/30"
        />
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <Filter className="h-3.5 w-3.5 text-ink-muted" />
        {FILTERS.map((f) => {
          const isActive = f.value === filter;
          const count = counts[f.value];
          return (
            <Button
              key={f.value}
              type="button"
              size="sm"
              variant={isActive ? "default" : "outline"}
              onClick={() => onFilterChange(f.value)}
              className={cn(
                "rounded-pill text-[12px] font-semibold gap-1.5",
                isActive && "brand-gradient text-white border-0",
              )}
            >
              {f.label}
              {typeof count === "number" && (
                <span
                  className={cn(
                    "ml-1 inline-flex items-center justify-center rounded-pill px-1.5 text-[10px] font-mono",
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-muted text-ink-muted",
                  )}
                >
                  {count}
                </span>
              )}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
