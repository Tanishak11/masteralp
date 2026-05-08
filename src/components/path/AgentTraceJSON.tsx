"use client";

import { useState } from "react";

import type { AgentTraceEntry } from "@/lib/types/path";

/**
 * AgentTraceJSON — the "for nerds" toggle inside the Reasoning Drawer.
 *
 * Plan §3: "The 'for nerds' toggle reveals the AgentTrace JSON for
 * transparency — Linear's command palette aesthetic. This is the first
 * time a student-facing AI tutor has shown its work like this."
 *
 * Closed by default. Open: monospaced, syntax-thinned JSON of every
 * agent invocation that contributed to the chosen action.
 */
export function AgentTraceJSON({ traces }: { traces: AgentTraceEntry[] }) {
  const [open, setOpen] = useState(false);

  if (traces.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="
          self-start text-xs text-muted-foreground/80
          underline underline-offset-4 decoration-dotted
          hover:text-foreground
          focus-visible:outline-none focus-visible:text-foreground
        "
      >
        {open ? "hide full trace" : "show full trace (for nerds) ›"}
      </button>
      {open ? (
        <pre
          className="
            max-h-72 overflow-auto rounded-lg border border-border/60
            bg-muted/40 p-3 font-mono text-[11px] leading-snug text-foreground/80
          "
        >
          {JSON.stringify(traces, null, 2)}
        </pre>
      ) : null}
    </div>
  );
}
