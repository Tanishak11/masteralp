"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Filter } from "lucide-react";

/**
 * UX Wave 2 — concept filter chips for the Path page.
 *
 * Filter values map to a `?filter=…` query param so the URL is shareable.
 *   all          — every concept the planner placed on the mountain
 *   review       — concepts due to be reviewed (BKT retention < 0.6)
 *   below        — concepts below proficiency (pKnown < 0.7)
 *   mastered     — concepts at or above proficiency (pKnown ≥ 0.85)
 */

export type PathFilter = "all" | "review" | "below" | "mastered";

const FILTERS: Array<{ value: PathFilter; label: string; tint: string }> = [
  { value: "all",      label: "All",              tint: "" },
  { value: "review",   label: "Due to review",    tint: "bg-momentum-soft text-momentum-deep border-momentum/40" },
  { value: "below",    label: "Below proficient", tint: "bg-destructive/10 text-destructive border-destructive/40" },
  { value: "mastered", label: "Mastered",         tint: "bg-progress-soft text-progress-deep border-progress/40" },
];

export function FilterBar({
  counts,
}: {
  counts: Partial<Record<PathFilter, number>>;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const pathname = usePathname();
  const current = (params.get("filter") as PathFilter | null) ?? "all";

  function setFilter(next: PathFilter) {
    const sp = new URLSearchParams(params.toString());
    if (next === "all") sp.delete("filter");
    else sp.set("filter", next);
    const q = sp.toString();
    router.push(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <Filter className="h-3.5 w-3.5 text-ink-muted" />
      {FILTERS.map((f) => {
        const isActive = f.value === current;
        const count = counts[f.value];
        return (
          <Button
            key={f.value}
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setFilter(f.value)}
            className={cn(
              "rounded-pill text-[12px] font-semibold gap-1.5 border-border",
              isActive && "shadow-depth-1",
              isActive && f.tint,
              !isActive && "hover:bg-muted/40",
            )}
          >
            {f.label}
            {typeof count === "number" && (
              <span
                className={cn(
                  "ml-1 inline-flex items-center justify-center rounded-pill px-1.5 text-[10px] font-mono",
                  isActive ? "bg-white/30 text-current" : "bg-muted text-ink-muted",
                )}
              >
                {count}
              </span>
            )}
          </Button>
        );
      })}
    </div>
  );
}
