"use client";

import { useMemo, useState } from "react";
import { AgentCard } from "./AgentCard";
import { AgentClassFilter } from "./AgentClassFilter";
import type {
  AgentClass,
  AgentTransparencyCard,
} from "@/lib/services/agents/transparency";

/**
 * UX Wave 8 — Filterable agent grid (shared by /agents + /student/agents).
 *
 * Receives the canonical 14-card list and optionally a per-student
 * lastTouched map (id → ISO timestamp). The class filter is purely
 * client-side; the parent server component supplies the data + the
 * timeline strip.
 */
export function AgentTransparencyGrid({
  agents,
  lastTouchedMap,
}: {
  agents: AgentTransparencyCard[];
  lastTouchedMap?: Record<string, string | null>;
}) {
  const [selected, setSelected] = useState<Set<AgentClass>>(new Set());

  const filtered = useMemo(() => {
    if (selected.size === 0) return agents;
    return agents.filter((a) => selected.has(a.class));
  }, [agents, selected]);

  return (
    <div className="space-y-6">
      <AgentClassFilter selected={selected} onChange={setSelected} />
      <p className="text-xs text-ink-muted">
        Showing {filtered.length} of {agents.length} agents
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((agent) => (
          <AgentCard
            key={agent.id}
            agent={agent}
            lastTouchedTs={lastTouchedMap?.[agent.id] ?? null}
          />
        ))}
      </div>
    </div>
  );
}
