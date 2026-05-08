"use client";

import { Thermometer, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * UX Wave 3 — SE thermometer at the bottom of an active adaptive test.
 *
 * Atlas's IRT engine narrows the standard error of its mastery estimate
 * with each answered question. The thermometer renders that shrinking
 * confidence interval as a horizontal bar that fills in toward the
 * `targetSE` threshold; when the SE crosses below threshold, the bar
 * pulses gently and the "Stop early" affordance becomes available
 * (rendered separately by StopEarlyButton).
 */

type Props = {
  seCurrent: number;
  targetSE: number;
  /** Optional starting SE — informs the first-served baseline. */
  seStart?: number;
  className?: string;
};

export function SeThermometer({ seCurrent, targetSE, seStart = 1.0, className }: Props) {
  const start = Math.max(targetSE, seStart);
  const remaining = Math.max(0, seCurrent - targetSE);
  const total = Math.max(0.0001, start - targetSE);
  const progress = Math.max(0, Math.min(1, 1 - remaining / total));
  const pct = Math.round(progress * 100);
  const passed = seCurrent <= targetSE;

  return (
    <section
      aria-labelledby="se-thermometer-label"
      className={cn(
        "rounded-card border border-border bg-card p-5 shadow-depth-1 space-y-3",
        passed && "border-progress/30 bg-progress-soft",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p
          id="se-thermometer-label"
          className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted"
        >
          <Thermometer className={cn("h-3 w-3", passed ? "text-progress-deep" : "text-thinking")} />
          Atlas's confidence
        </p>
        <p
          className={cn(
            "text-[12px] font-mono tabular-nums",
            passed ? "text-progress-deep" : "text-ink",
          )}
        >
          SE <span className="font-bold">{seCurrent.toFixed(2)}</span>
          <span className="text-ink-muted"> / target </span>
          <span className="font-bold">{targetSE.toFixed(2)}</span>
        </p>
      </div>

      <div
        className="relative h-3 rounded-pill bg-muted overflow-hidden"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={`Atlas confidence ${pct}%`}
      >
        <div
          className={cn(
            "absolute inset-y-0 left-0 transition-[width] duration-300 ease-snap rounded-pill",
            passed
              ? "bg-progress glow-progress"
              : "bg-thinking",
          )}
          style={{ width: `${pct}%` }}
        />
        {/* Target marker */}
        <div
          className="absolute top-0 bottom-0 w-[2px] bg-progress-deep opacity-90"
          style={{ left: "100%" }}
          aria-hidden
        />
      </div>

      <p className="text-xs text-ink-muted leading-relaxed flex items-start gap-1.5">
        {passed ? (
          <>
            <Sparkles className="h-3 w-3 mt-0.5 shrink-0 text-progress-deep" />
            <span>
              Atlas reached its target confidence —{" "}
              <span className="font-semibold text-progress-deep">you can stop early.</span>
            </span>
          </>
        ) : (
          <span>
            Atlas tightens its estimate with every answer. Each correct
            answer shrinks the bar; the test ends automatically when the
            bar fills.
          </span>
        )}
      </p>
    </section>
  );
}
