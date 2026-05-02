"use client";

import { useEffect, useState } from "react";

/**
 * AtlasThinkingLine — names the work in flight.
 *
 * Plan §6 ("the choreography of intelligence"): we replace every
 * loading state with named intelligence. Instead of a spinner or a
 * generic "AI is thinking…", we cycle through specific verbs from the
 * agent registry that describe the actual work happening.
 *
 * This is the *visible* surface of the intelligence layer — every
 * other LLM chatbot says "thinking…"; Atlas says "Reading lecture 7…",
 * "Cross-referencing your notes from last Thursday…", "Asking the
 * Critic to verify…". Each line makes the system feel smarter than the
 * typical chatbot — because it *is* doing more.
 *
 * The verbs cycle every ~1.6s with a calm fade. The component takes an
 * optional `verbs` prop so callers in other contexts (Analysis Card,
 * Knowledge Map Focus Walk) can supply their own set.
 */

const DEFAULT_VERBS = [
  "Reading lecture 7…",
  "Cross-referencing your notes…",
  "Searching the worked examples…",
  "Asking the Critic to verify…",
  "Pulling the relevant chunks…",
];

export function AtlasThinkingLine({ verbs }: { verbs?: string[] }) {
  const list = verbs && verbs.length > 0 ? verbs : DEFAULT_VERBS;
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const id = window.setInterval(
      () => setIndex((i) => (i + 1) % list.length),
      1600,
    );
    return () => window.clearInterval(id);
  }, [list.length]);

  return (
    <div
      className="flex items-center gap-2 text-sm text-muted-foreground"
      aria-live="polite"
      aria-atomic="true"
    >
      <span
        aria-hidden="true"
        className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent-thinking,oklch(0.65_0.18_220))]"
      />
      <span key={index} className="animate-in fade-in duration-200">
        {list[index]}
      </span>
    </div>
  );
}
