import type { Metadata } from "next";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { AgentTransparencyGrid } from "@/components/agents/AgentTransparencyGrid";
import { listAgents } from "@/lib/services/agents/transparency";

/**
 * UX Wave 8 — Public agent transparency dashboard.
 *
 * Logged-out marketing surface. Lists all 14 council + bootstrap
 * agents with descriptions, sanitized sample I/O, and patent refs.
 * No per-student timeline (that's the authed `/student/agents`
 * variant).
 */

export const metadata: Metadata = {
  title: "The Atlas council · 14 agents, transparently",
  description:
    "Every agent that touches your learning path, what it does, and a sanitized sample of how it thinks. No magic — just specialists.",
};

export default function PublicAgentsPage() {
  const agents = listAgents();
  return (
    <div className="min-h-screen bg-surface-canvas">
      <div className="max-w-6xl mx-auto px-4 py-12 space-y-10">
        <header className="rounded-pebble border border-border bg-card p-8 shadow-depth-3 flex flex-col-reverse gap-5 sm:flex-row sm:items-start sm:gap-6">
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-ink-muted">
              Atlas transparency
            </p>
            <h1 className="page-title text-4xl mt-1">The council, in the open.</h1>
            <p className="mt-3 text-base text-ink leading-relaxed max-w-2xl">
              Atlas isn&apos;t one giant LLM call. It&apos;s {agents.length} specialists
              that collaborate on every decision — planning, picking, checking,
              explaining. Here&apos;s every one, what it does, and a sanitized
              example of its inputs and outputs.
            </p>
          </div>
          <AtlasMascot pose="thinking" accessory="graduation-cap" size={120} animate />
        </header>
        <AgentTransparencyGrid agents={agents} />
      </div>
    </div>
  );
}
