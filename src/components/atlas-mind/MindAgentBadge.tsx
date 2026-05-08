"use client";

import { Brain, Compass, Sparkles, ShieldCheck, Target, Bell } from "lucide-react";

/**
 * UX Wave 7 — Agent identity chip.
 *
 * Maps an `agentId` to a small colored chip so the user can recognize
 * the agent at a glance. Falls back to a generic Atlas chip for
 * unknown ids.
 */

const REGISTRY: Record<
  string,
  { label: string; icon: typeof Brain; tone: string }
> = {
  director: { label: "Director", icon: Compass, tone: "bg-thinking-soft text-thinking" },
  strategist: { label: "Strategist", icon: Target, tone: "bg-progress-soft text-progress-deep" },
  examiner: { label: "Examiner", icon: Sparkles, tone: "bg-momentum-soft text-momentum-deep" },
  verifier: { label: "Verifier", icon: ShieldCheck, tone: "bg-summit-soft text-momentum-deep" },
  "open-response-grader": { label: "Grader", icon: Sparkles, tone: "bg-thinking-soft text-thinking" },
  nudges: { label: "Nudge", icon: Bell, tone: "bg-momentum-soft text-momentum-deep" },
};

export function MindAgentBadge({ agentId }: { agentId: string }) {
  const entry = REGISTRY[agentId] ?? { label: "Atlas", icon: Brain, tone: "bg-surface-canvas text-ink" };
  const Icon = entry.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest ${entry.tone}`}
    >
      <Icon className="h-3 w-3" />
      {entry.label}
    </span>
  );
}
