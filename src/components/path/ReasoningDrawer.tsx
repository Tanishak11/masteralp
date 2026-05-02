"use client";

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

import type { PathViewModel } from "@/lib/types/path";

import { AgentTraceJSON } from "./AgentTraceJSON";
import { AlternativeActionRow } from "./AlternativeActionRow";
import { CounterfactualToggle } from "./CounterfactualToggle";
import { PredictiveSparkline } from "./PredictiveSparkline";
import { ReasoningChain } from "./ReasoningChain";

/**
 * ReasoningDrawer — the "Why this ›" surface.
 *
 * Plan §3 + §7.5: the drawer that earns the system its trust.
 * Layered, calmly animated reveal that shows which agents weighed in,
 * what each said, the projected mastery curve, the alternatives the
 * student can swap to, and the counterfactual.
 *
 * Layout (top → bottom):
 *   1. ReasoningChain — agent rows (the meat)
 *   2. PredictiveSparkline — 7-day projected curve
 *   3. CounterfactualToggle — "what if I skip today?"
 *   4. Alternatives — 0–2 discarded Tactician candidates with swap CTA
 *   5. AgentTraceJSON — "for nerds" toggle
 *
 * Side: bottom sheet on mobile (handles via swipe-down), right sheet on
 * desktop. Width capped to 480px so it doesn't dominate the page.
 *
 * Open/close is controlled — the parent (WhyThisButton) owns state so
 * the Esc key + backdrop tap both close cleanly via base-ui defaults.
 */
export function ReasoningDrawer({
  vm,
  courseId,
  open,
  onOpenChange,
}: {
  vm: PathViewModel;
  courseId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="
          flex w-full flex-col gap-8 overflow-y-auto
          sm:max-w-[480px]
        "
      >
        <header className="flex flex-col gap-2">
          <SheetTitle className="sr-only">Why this action</SheetTitle>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Reasoning
          </p>
          <h2 className="text-xl font-medium leading-snug text-foreground">
            {vm.reasoningChain.summary}
          </h2>
        </header>

        <ReasoningChain chain={vm.reasoningChain} />

        {vm.predictiveCurve ? (
          <section className="flex flex-col gap-3">
            <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Where this gets you
            </h3>
            <PredictiveSparkline curve={vm.predictiveCurve} />
          </section>
        ) : null}

        {vm.alternatives.length > 0 ? (
          <section className="flex flex-col gap-3">
            <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Or — swap to one of these
            </h3>
            <div className="flex flex-col gap-2">
              {vm.alternatives.map((alt) => (
                <AlternativeActionRow
                  key={alt.id}
                  action={alt}
                  courseId={courseId}
                />
              ))}
            </div>
          </section>
        ) : null}

        {/* Counterfactual + nerd-mode trace, both quiet by default. */}
        <div className="flex flex-col gap-4">
          {vm.counterfactual ? (
            <CounterfactualToggle counterfactual={vm.counterfactual} />
          ) : null}
          <AgentTraceJSON traces={vm.trace} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
