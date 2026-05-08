"use client";

import { useState } from "react";
import { Play, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * UX Wave 3 — calm "Run tests" button for open-response sandbox
 * questions (Phase 18). Tracks 4 states:
 *
 *   idle     — neutral pill, ready to run
 *   running  — spinner + "Running…"
 *   passed   — momentary green pulse, then back to idle (auto-reset 1.5s)
 *   failed   — momentary red pulse, then back to idle (auto-reset 1.5s)
 *
 * Calls a passed-in `onRun` callback that the parent uses to wire to
 * the existing `/api/student/sessions/[id]/sandbox-run` endpoint.
 */

type Status = "idle" | "running" | "passed" | "failed";

type Props = {
  onRun: () => Promise<{ passed: boolean }>;
  disabled?: boolean;
  className?: string;
};

export function SandboxRunButton({ onRun, disabled, className }: Props) {
  const [status, setStatus] = useState<Status>("idle");

  async function fire() {
    setStatus("running");
    try {
      const r = await onRun();
      setStatus(r.passed ? "passed" : "failed");
    } catch {
      setStatus("failed");
    } finally {
      setTimeout(() => setStatus("idle"), 1500);
    }
  }

  const meta = STATUS_META[status];
  const Icon = meta.icon;

  return (
    <button
      type="button"
      onClick={fire}
      disabled={disabled || status === "running"}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-pill px-4 py-2 text-[12px] font-bold uppercase tracking-widest",
        "border shadow-depth-1 transition-all duration-150 ease-snap",
        meta.cls,
        disabled && "opacity-60 cursor-not-allowed",
        className,
      )}
      aria-live="polite"
    >
      <Icon className={cn("h-3 w-3", status === "running" && "animate-spin")} strokeWidth={2.4} />
      {meta.label}
    </button>
  );
}

const STATUS_META: Record<
  Status,
  { label: string; cls: string; icon: typeof Play }
> = {
  idle:    { label: "Run tests",    cls: "bg-thinking-soft text-thinking border-thinking/30 hover:bg-thinking/15", icon: Play },
  running: { label: "Running…",     cls: "bg-thinking-soft text-thinking border-thinking/30 cursor-wait",          icon: Loader2 },
  passed:  { label: "All passed ✓", cls: "bg-progress-soft text-progress-deep border-progress/30 glow-progress",   icon: CheckCircle2 },
  failed:  { label: "Tests failed", cls: "bg-destructive/10 text-destructive border-destructive/30",               icon: AlertCircle },
};
