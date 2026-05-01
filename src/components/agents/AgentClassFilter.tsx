"use client";

import type { AgentClass } from "@/lib/services/agents/transparency";

const ORDER: AgentClass[] = ["planner", "tutor", "verifier", "cohort", "cold-start", "ops"];

const LABELS: Record<AgentClass, string> = {
  planner: "Planner",
  tutor: "Tutor",
  verifier: "Verifier",
  cohort: "Cohort",
  "cold-start": "Cold-start",
  ops: "Ops",
};

/**
 * UX Wave 8 — Class filter chips for the agent transparency page.
 *
 * Multi-select chips. Empty selection means "show all"; any non-empty
 * subset filters the cards.
 */
export function AgentClassFilter({
  selected,
  onChange,
}: {
  selected: ReadonlySet<AgentClass>;
  onChange: (next: Set<AgentClass>) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => onChange(new Set())}
        className={`rounded-pill px-3 py-1 text-xs font-bold transition-colors ${
          selected.size === 0
            ? "bg-progress text-white"
            : "border border-border text-ink-muted hover:text-ink"
        }`}
      >
        All
      </button>
      {ORDER.map((cls) => {
        const active = selected.has(cls);
        return (
          <button
            key={cls}
            type="button"
            onClick={() => {
              const next = new Set(selected);
              if (next.has(cls)) next.delete(cls);
              else next.add(cls);
              onChange(next);
            }}
            className={`rounded-pill px-3 py-1 text-xs font-bold transition-colors ${
              active
                ? "bg-progress text-white"
                : "border border-border text-ink-muted hover:text-ink"
            }`}
          >
            {LABELS[cls]}
          </button>
        );
      })}
    </div>
  );
}
