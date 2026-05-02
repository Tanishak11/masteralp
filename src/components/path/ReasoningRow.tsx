import type { ReasoningRow as ReasoningRowData } from "@/lib/types/path";

/**
 * ReasoningRow — one bullet inside the Reasoning Drawer.
 *
 * Layout (plan §3 — the "magic" surface):
 *
 *   AGENT NAME (small caps)   The signal text continues here, plain English.
 *                                                     [optional source]
 *
 * Magazine-grade typography: small-caps agent label on the left, plain
 * sentence on the right, optional grey source attribution at the end.
 * Each row reads like a tiny credit line.
 *
 * Server component — pure presentation.
 */
export function ReasoningRow({ row }: { row: ReasoningRowData }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] items-baseline gap-x-4 gap-y-1 sm:grid-cols-[8rem_1fr]">
      <div
        className="
          text-[11px] font-medium uppercase tracking-[0.14em]
          text-muted-foreground
        "
      >
        {row.agentDisplayName}
      </div>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <p className="text-sm leading-snug text-foreground">{row.signal}</p>
        {row.source ? (
          <span className="text-xs text-muted-foreground/75">· {row.source}</span>
        ) : null}
        {row.confidence != null ? (
          <span className="text-xs tabular-nums text-muted-foreground/60">
            ({Math.round(row.confidence * 100)}%)
          </span>
        ) : null}
      </div>
    </div>
  );
}
