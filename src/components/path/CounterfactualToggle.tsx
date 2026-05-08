"use client";

import { useState } from "react";

import type { CounterfactualProjection } from "@/lib/types/path";

/**
 * CounterfactualToggle — "what if I skip today?" reveal.
 *
 * Plan §7.5.7: "subtle, only on demand. Calm copy, never alarmist."
 * Renders a tiny toggle line; on tap, expands to show the projected
 * readiness delta + the Coach-written calm copy.
 *
 * Closed state is one short link. Open state is a small inset card —
 * never a popup, never a modal. The whole thing fits in the drawer.
 */
export function CounterfactualToggle({
  counterfactual,
}: {
  counterfactual: CounterfactualProjection;
}) {
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="
          self-start text-xs text-muted-foreground/80
          underline underline-offset-4 decoration-dotted
          hover:text-foreground
          focus-visible:outline-none focus-visible:text-foreground
        "
      >
        what if I skip today?
      </button>
    );
  }

  const deltaPct = Math.round(Math.abs(counterfactual.projectedReadinessDelta) * 100);
  const sign = counterfactual.projectedReadinessDelta < 0 ? "-" : "";

  return (
    <div className="rounded-lg border border-border/60 bg-muted/30 px-4 py-3">
      <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
        Skip today
      </p>
      <p className="mt-1 text-sm leading-snug text-foreground">
        {counterfactual.copy}
      </p>
      <p className="mt-2 text-xs tabular-nums text-muted-foreground">
        Projected readiness delta:{" "}
        <span className="font-medium text-foreground">
          {sign}
          {deltaPct}%
        </span>
      </p>
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="mt-2 text-xs text-muted-foreground/70 hover:text-foreground"
      >
        hide
      </button>
    </div>
  );
}
