"use client";

import { useState } from "react";

import type { AmbientAgentActivity } from "@/lib/types/path";

/**
 * AmbientAgentDot — plan §6 "Ambient agent presence".
 *
 * "When agents are thinking off-stage (Strategist computing tomorrow's
 * plan, Class Strategist updating cohort intelligence), there's no
 * spinner — but a single subtle dot near the streak ticker pulses
 * slowly. Hover or tap → a small popover names the work."
 *
 * For P6 MVP: when `activeAgents` is non-empty, render the dot + a
 * compact popover. When empty, render nothing (no chrome ever).
 *
 * The pre-session warmer (P14) is what fills this list with real
 * activity (Tactician + Strategist + Curator + Coach + Examiner all
 * warming in parallel before the student taps Start).
 */
export function AmbientAgentDot({
  agents,
}: {
  agents: AmbientAgentActivity[];
}) {
  const [open, setOpen] = useState(false);
  if (agents.length === 0) return null;

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        aria-label={`${agents.length} agent${agents.length === 1 ? "" : "s"} working in the background`}
        aria-expanded={open}
        className="inline-flex items-center justify-center rounded-full p-1"
      >
        <span
          aria-hidden="true"
          className="
            inline-block h-1.5 w-1.5 animate-pulse rounded-full
            bg-[var(--accent-thinking,oklch(0.65_0.18_220))]
          "
        />
      </button>
      {open ? (
        <div
          role="tooltip"
          className="
            absolute right-0 top-full z-20 mt-1 w-56 rounded-lg
            border border-border/70 bg-[var(--surface-elevated,white)]
            p-3 text-[12px] shadow-[var(--shadow-depth-2)]
          "
        >
          <p className="mb-1 text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            Working in the background
          </p>
          <ul className="space-y-1">
            {agents.map((a) => (
              <li key={`${a.agentId}-${a.startedAt}`} className="text-foreground/90">
                {a.workDescription}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
