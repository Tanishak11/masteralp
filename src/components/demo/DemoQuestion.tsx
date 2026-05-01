"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ArrowRight, CheckCircle2, XCircle } from "lucide-react";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { StreamingText } from "@/components/streaming/StreamingText";
import { DEMO_QUESTION } from "@/lib/demo/fixtures";
import { cn } from "@/lib/utils";

/**
 * UX Wave 8 — /demo single-question phase.
 *
 * Multiple-choice on recursion clarity. After the user picks, we
 * render a short rationale (streamed) and unlock the Continue button.
 * No real grading — `correct` is hardcoded in the fixture.
 */
export function DemoQuestion({ onContinue }: { onContinue: () => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const correct = picked
    ? DEMO_QUESTION.options.find((o) => o.key === picked)?.correct ?? false
    : null;

  return (
    <div className="max-w-2xl mx-auto px-4 py-10">
      <div className="rounded-pebble border border-border bg-surface-elevated p-6 shadow-depth-2">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          Question 1 of 1
        </p>
        <h2 className="mt-2 text-xl font-bold text-ink-strong leading-tight">
          {DEMO_QUESTION.prompt}
        </h2>
        <ol className="mt-5 space-y-2.5">
          {DEMO_QUESTION.options.map((o) => {
            const selected = picked === o.key;
            const showResult = !!picked;
            const isCorrectChoice = o.correct;
            return (
              <li key={o.key}>
                <button
                  type="button"
                  onClick={() => !picked && setPicked(o.key)}
                  disabled={!!picked}
                  className={cn(
                    "w-full text-left flex items-start gap-3 rounded-tile border px-4 py-3 transition-colors",
                    !showResult &&
                      "border-border bg-surface-canvas hover:border-progress/50",
                    showResult && selected && isCorrectChoice && "border-progress bg-progress-soft",
                    showResult && selected && !isCorrectChoice && "border-destructive bg-destructive/5",
                    showResult && !selected && isCorrectChoice && "border-progress/40 bg-progress-soft/40",
                    showResult && !selected && !isCorrectChoice && "border-border bg-surface-canvas opacity-60",
                  )}
                >
                  <span
                    className={cn(
                      "h-6 w-6 shrink-0 rounded-full text-xs font-bold flex items-center justify-center",
                      showResult && selected && isCorrectChoice && "bg-progress text-white",
                      showResult && selected && !isCorrectChoice && "bg-destructive text-white",
                      (!showResult || (!selected && !isCorrectChoice)) && "bg-surface-elevated text-ink-strong border border-border",
                      showResult && !selected && isCorrectChoice && "bg-progress text-white",
                    )}
                  >
                    {showResult && selected && (isCorrectChoice ? "✓" : "×")}
                    {showResult && !selected && isCorrectChoice && "✓"}
                    {!showResult && o.key}
                  </span>
                  <span className="text-sm text-ink-strong leading-relaxed">{o.text}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      {picked && (
        <div className="mt-5 rounded-pebble border border-border bg-surface-warm/40 p-5 flex items-start gap-4 animate-in-fade">
          <AtlasMascot pose={correct ? "celebrating" : "encouraging"} size={56} animate />
          <div className="min-w-0">
            <p className={`text-sm font-bold flex items-center gap-1.5 ${correct ? "text-progress-deep" : "text-momentum-deep"}`}>
              {correct ? (
                <>
                  <CheckCircle2 className="h-4 w-4" /> Got it.
                </>
              ) : (
                <>
                  <XCircle className="h-4 w-4" /> Not quite.
                </>
              )}
            </p>
            <p className="mt-1.5 text-sm text-ink leading-relaxed">
              <StreamingText text={DEMO_QUESTION.rationale} />
            </p>
          </div>
        </div>
      )}
      {picked && (
        <div className="mt-6 flex justify-end">
          <Button
            onClick={onContinue}
            className="rounded-pill bg-progress text-white border-0 shadow-depth-2 hover:opacity-90"
          >
            Continue <ArrowRight className="ml-1.5 h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}
