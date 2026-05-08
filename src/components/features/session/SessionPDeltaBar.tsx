import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * UX Wave 2 — pKnown delta indicator shown at session-complete.
 *
 * Renders one row per touched concept showing BKT before vs after the
 * session, with an arrow + numeric delta. Calm visual: a horizontal
 * bar with two markers (start + end) and a line between them.
 */

export type ConceptDelta = {
  conceptId: string;
  conceptName: string;
  pKnownBefore: number;
  pKnownAfter: number;
};

export function SessionPDeltaBar({ deltas }: { deltas: ConceptDelta[] }) {
  if (deltas.length === 0) return null;
  return (
    <div className="rounded-card border border-border bg-card p-5 shadow-depth-1 space-y-3">
      <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
        How your mastery moved
      </p>
      <ul className="space-y-3">
        {deltas.map((d) => {
          const before = clamp(d.pKnownBefore);
          const after = clamp(d.pKnownAfter);
          const delta = after - before;
          const dir =
            Math.abs(delta) < 0.01 ? "flat" : delta > 0 ? "up" : "down";
          return (
            <li key={d.conceptId} className="flex items-center gap-4">
              <p className="w-44 sm:w-56 truncate text-sm font-medium text-ink-strong">
                {d.conceptName}
              </p>
              <div className="flex-1 relative h-2 rounded-pill bg-muted overflow-hidden">
                <div
                  className={cn(
                    "absolute inset-y-0 rounded-pill",
                    dir === "up" && "bg-progress",
                    dir === "down" && "bg-momentum",
                    dir === "flat" && "bg-thinking",
                  )}
                  style={{
                    left: `${Math.min(before, after) * 100}%`,
                    width: `${Math.abs(delta) * 100 || 1}%`,
                  }}
                />
                <span
                  className="absolute -top-0.5 h-3 w-[2px] bg-ink-subtle"
                  style={{ left: `${before * 100}%` }}
                />
                <span
                  className={cn(
                    "absolute -top-0.5 h-3 w-[2px]",
                    dir === "up" && "bg-progress-deep",
                    dir === "down" && "bg-momentum-deep",
                    dir === "flat" && "bg-thinking",
                  )}
                  style={{ left: `${after * 100}%` }}
                />
              </div>
              <span
                className={cn(
                  "inline-flex items-center gap-1 w-20 text-[12px] font-mono justify-end",
                  dir === "up" && "text-progress-deep",
                  dir === "down" && "text-momentum-deep",
                  dir === "flat" && "text-ink-muted",
                )}
              >
                {dir === "up" && <ArrowUpRight className="h-3 w-3" />}
                {dir === "down" && <ArrowDownRight className="h-3 w-3" />}
                {dir === "flat" && <Minus className="h-3 w-3" />}
                {delta >= 0 ? "+" : ""}
                {(delta * 100).toFixed(0)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function clamp(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}
