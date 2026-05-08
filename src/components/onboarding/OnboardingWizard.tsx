"use client";

import { useCallback, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { AtlasMascot, type MascotPose } from "@/components/mascot/AtlasMascot";
import { StreamingText } from "@/components/streaming/StreamingText";
import { OnboardingProgress } from "./OnboardingProgress";
import { cn } from "@/lib/utils";

/**
 * UX Wave 6 — Shared onboarding wizard shell.
 *
 * Holds the brand mark, mascot, narration, progress dots, and
 * back/next/skip controls. Each step provides its own body content
 * via the `render` prop. Steps may opt out of the Skip link by
 * setting `mandatory: true` (e.g. accept terms).
 *
 * Lifecycle:
 *   onStepChange(stepIndex) — fires on every navigation.
 *   onFinish()              — called when the user reaches the last
 *                             step's primary CTA. Wizard awaits the
 *                             promise + shows a spinner; the step is
 *                             responsible for any final mutations.
 */

export interface OnboardingStepDef {
  id: string;
  mascot: MascotPose;
  /** Display title shown above the body. Keep ≤ 6 words. */
  title: string;
  /** Streamed narration line. One or two sentences. */
  narration: string;
  /** Optional accent on the mascot (graduation cap, pointer, magnifier). */
  accessory?: "graduation-cap" | "pointer" | "magnifier" | null;
  /** Step body. Receives a `next` callback the step can wire to a
   * primary action's onClick. */
  render: (ctx: {
    next: () => void;
    isFinishing: boolean;
    isFinalStep: boolean;
  }) => ReactNode;
  /** When true, hide the Skip link on this step. */
  mandatory?: boolean;
  /** When true, hide the wizard's Next button (the step provides its
   * own primary CTA via `next`). */
  hideNextButton?: boolean;
  /** Override the Next-button label on this step. */
  nextLabel?: string;
}

export function OnboardingWizard({
  steps,
  onStepChange,
  onFinish,
  onSkip,
  className,
  initialStepIndex = 0,
  /** Render inside an existing layout (no full-screen wrapper). */
  nested = false,
}: {
  steps: OnboardingStepDef[];
  onStepChange?: (index: number) => void;
  onFinish: () => Promise<void> | void;
  onSkip?: () => void;
  className?: string;
  initialStepIndex?: number;
  nested?: boolean;
}) {
  const [index, setIndex] = useState(initialStepIndex);
  const [finishing, setFinishing] = useState(false);
  const step = steps[index]!;
  const isFinalStep = index === steps.length - 1;

  const goNext = useCallback(async () => {
    if (isFinalStep) {
      setFinishing(true);
      try {
        await onFinish();
      } finally {
        setFinishing(false);
      }
      return;
    }
    const next = Math.min(steps.length - 1, index + 1);
    setIndex(next);
    onStepChange?.(next);
  }, [index, isFinalStep, onFinish, onStepChange, steps.length]);

  const goBack = useCallback(() => {
    const prev = Math.max(0, index - 1);
    setIndex(prev);
    onStepChange?.(prev);
  }, [index, onStepChange]);

  return (
    <div
      className={cn(
        nested
          ? "py-2"
          : "min-h-screen flex items-center justify-center bg-surface-canvas px-4 sm:px-8 py-6",
        className,
      )}
    >
      <div className="w-full max-w-2xl mx-auto">
        <div className="mb-6 flex justify-center">
          <OnboardingProgress total={steps.length} current={index} />
        </div>

        <div className="rounded-pebble bg-surface-elevated shadow-depth-2 border border-border p-6 sm:p-10">
          <div className="flex flex-col items-center text-center mb-6">
            <AtlasMascot
              pose={step.mascot}
              accessory={step.accessory ?? null}
              size={108}
              animate
            />
            <h1 className="mt-5 text-2xl sm:text-3xl font-bold tracking-tight text-ink-strong">
              {step.title}
            </h1>
            <div className="mt-3 max-w-xl text-sm sm:text-base text-ink leading-relaxed">
              <StreamingText key={step.id} text={step.narration} />
            </div>
          </div>

          <div className="mt-2">
            {step.render({ next: goNext, isFinishing: finishing, isFinalStep })}
          </div>

          {!step.hideNextButton && (
            <div className="mt-8 flex items-center gap-3">
              {index > 0 ? (
                <Button
                  variant="outline"
                  onClick={goBack}
                  className="rounded-pill"
                  disabled={finishing}
                >
                  <ArrowLeft className="mr-1.5 h-4 w-4" /> Back
                </Button>
              ) : (
                <span className="flex-1" />
              )}
              <span className="flex-1" />
              <Button
                onClick={goNext}
                className="rounded-pill bg-progress text-white border-0 shadow-depth-2 hover:opacity-90"
                disabled={finishing}
              >
                {finishing && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                {step.nextLabel ?? (isFinalStep ? "Take me to Atlas" : "Next")}
                {!finishing && <ArrowRight className="ml-1.5 h-4 w-4" />}
              </Button>
            </div>
          )}

          {!step.mandatory && onSkip && !isFinalStep && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={onSkip}
                className="text-xs text-ink-muted hover:text-ink-strong transition-colors"
              >
                Skip for now
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
