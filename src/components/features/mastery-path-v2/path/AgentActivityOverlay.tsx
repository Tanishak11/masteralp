"use client";

import {
  Book,
  BrainCircuit,
  Calendar,
  Check,
  Loader2,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Save,
  Search,
  TriangleAlert,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { translateTool, type ToolIcon } from "@/lib/agents/tool-labels";
import type { ActivityStep } from "./useAgentActivity";

interface Props {
  steps: ActivityStep[];
  /// True while the run is in progress; controls the wrapper opacity + the
  /// blurred background. Once false, the overlay fades out.
  visible: boolean;
  /// Optional headline override (e.g. "Replaying your last plan").
  headline?: string;
}

const ICON_MAP: Record<ToolIcon, typeof Sparkles> = {
  "book-open": Book,
  graph: BrainCircuit,
  calendar: Calendar,
  search: Search,
  brain: BrainCircuit,
  save: Save,
  log: ScrollText,
  "shield-check": ShieldCheck,
  sparkles: Sparkles,
  scroll: ScrollText,
};

/**
 * Full-bleed overlay shown during cold-start path generation OR a brief
 * scripted replay on warm load. Sits on top of the empty journey scene; the
 * parent fades it out with `visible=false` once the real path is ready.
 *
 * a11y: announces step changes via aria-live="polite". Each step has an
 * implicit role so screen readers narrate the step name + status.
 */
export function AgentActivityOverlay({ steps, visible, headline }: Props) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy={visible}
      aria-label="Atlas is preparing your path"
      className={cn(
        "absolute inset-0 z-20 flex flex-col items-center justify-center gap-6 px-6 py-10 transition-opacity duration-500",
        "bg-[radial-gradient(circle_at_50%_40%,rgba(23,162,184,0.18),rgba(0,21,47,0.85)_70%)] backdrop-blur-md",
        visible ? "opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      <div className="text-center">
        <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.18em] text-teal-100 ring-1 ring-white/20">
          <Sparkles className="h-3 w-3" />
          Atlas is working
        </div>
        <h2 className="mt-3 text-xl font-semibold text-white sm:text-2xl">
          {headline ?? "Building your personal path…"}
        </h2>
        <p className="mt-1 max-w-md text-sm text-white/70">
          Reading your syllabus, weighing what you know, and finding the highest-impact concept for today.
        </p>
      </div>

      <ol className="flex w-full max-w-md flex-col gap-2">
        {steps.map((step) => (
          <ActivityRow key={step.name} step={step} />
        ))}
      </ol>
    </div>
  );
}

function ActivityRow({ step }: { step: ActivityStep }) {
  const label = translateTool(step.name);
  const Icon = ICON_MAP[label.icon] ?? Sparkles;

  return (
    <li
      data-status={step.status}
      className={cn(
        "flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-white/10 transition-all duration-200",
        step.status === "active" && "bg-white/12 ring-amber-200/30 shadow-[0_0_20px_-4px_rgba(252,191,73,0.45)]",
        step.status === "done" && "bg-white/5",
        step.status === "pending" && "bg-white/[0.025] opacity-60",
        step.status === "error" && "bg-rose-500/10 ring-rose-300/40",
      )}
      style={{
        animation:
          step.status !== "pending"
            ? "masteralp-up 320ms ease-out both"
            : undefined,
      }}
    >
      <span
        className={cn(
          "flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
          step.status === "active" && "bg-amber-300/20 text-amber-100",
          step.status === "done" && "bg-emerald-400/20 text-emerald-100",
          step.status === "pending" && "bg-white/8 text-white/50",
          step.status === "error" && "bg-rose-400/20 text-rose-100",
        )}
      >
        {step.status === "done" ? (
          <Check className="h-3.5 w-3.5" />
        ) : step.status === "active" ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : step.status === "error" ? (
          <TriangleAlert className="h-3.5 w-3.5" />
        ) : (
          <Icon className="h-3.5 w-3.5" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div
          className={cn(
            "text-[13px] font-medium leading-tight",
            step.status === "pending" ? "text-white/60" : "text-white",
          )}
        >
          {label.label}
        </div>
        <div
          className={cn(
            "truncate text-[11px]",
            step.status === "pending" ? "text-white/40" : "text-white/60",
          )}
        >
          {label.description}
        </div>
      </div>
    </li>
  );
}
