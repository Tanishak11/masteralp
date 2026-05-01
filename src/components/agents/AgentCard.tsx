import { Brain, Compass, ShieldCheck, Sparkles, Target, Users, Wrench } from "lucide-react";
import type { AgentClass, AgentTransparencyCard } from "@/lib/services/agents/transparency";
import { formatRelative } from "@/lib/i18n/format";

/**
 * UX Wave 8 — Single agent card.
 *
 * One per council agent. Shows label, class chip, description,
 * sanitized sample input/output, the patent ref (when applicable),
 * and on the authed `/student/agents` page the timestamp the agent
 * last touched this student's path.
 */

const CLASS_META: Record<AgentClass, { label: string; icon: typeof Brain; tone: string }> = {
  planner: { label: "Planner", icon: Compass, tone: "bg-progress-soft text-progress-deep" },
  tutor: { label: "Tutor", icon: Sparkles, tone: "bg-momentum-soft text-momentum-deep" },
  verifier: { label: "Verifier", icon: ShieldCheck, tone: "bg-summit-soft text-momentum-deep" },
  cohort: { label: "Cohort", icon: Users, tone: "bg-thinking-soft text-thinking" },
  "cold-start": { label: "Cold-start", icon: Target, tone: "bg-thinking-soft text-thinking" },
  ops: { label: "Ops", icon: Wrench, tone: "bg-surface-canvas text-ink" },
};

export function AgentCard({
  agent,
  lastTouchedTs,
}: {
  agent: AgentTransparencyCard;
  lastTouchedTs?: string | null;
}) {
  const cls = CLASS_META[agent.class];
  const ClsIcon = cls.icon;
  return (
    <article className="rounded-pebble border border-border bg-surface-elevated p-5 shadow-depth-2 hover:shadow-depth-3 transition-shadow">
      <div className="flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-pill px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest ${cls.tone}`}
        >
          <ClsIcon className="h-3 w-3" />
          {cls.label}
        </span>
        {agent.patentRef && (
          <span className="text-[10px] font-mono text-ink-subtle">{agent.patentRef}</span>
        )}
      </div>
      <h3 className="mt-3 text-base font-bold text-ink-strong">{agent.label}</h3>
      <p className="mt-1.5 text-sm text-ink leading-relaxed">{agent.description}</p>
      <div className="mt-4 grid gap-2.5 text-[11px]">
        <div className="rounded-tile border border-border bg-surface-canvas px-2.5 py-1.5">
          <p className="font-bold uppercase tracking-widest text-[9px] text-ink-muted">In</p>
          <pre className="mt-0.5 font-mono text-[11px] text-ink-strong leading-snug whitespace-pre-wrap">
            {agent.sampleInput}
          </pre>
        </div>
        <div className="rounded-tile border border-border bg-surface-canvas px-2.5 py-1.5">
          <p className="font-bold uppercase tracking-widest text-[9px] text-ink-muted">Out</p>
          <pre className="mt-0.5 font-mono text-[11px] text-ink-strong leading-snug whitespace-pre-wrap">
            {agent.sampleOutput}
          </pre>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between text-[11px] text-ink-subtle">
        <span>Wired: {agent.phase}</span>
        {lastTouchedTs && (
          <span className="text-ink-muted">
            Last touched your path {formatRelative(lastTouchedTs)}
          </span>
        )}
      </div>
    </article>
  );
}
