"use client";

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

import type { PathViewModel } from "@/lib/types/path";

import { AgentTraceJSON } from "./AgentTraceJSON";
import { AlternativeActionRow } from "./AlternativeActionRow";
import { MaterialReferenceButton } from "./analysis-card/MaterialReferenceButton";
import { CounterfactualToggle } from "./CounterfactualToggle";
import { PredictiveSparkline } from "./PredictiveSparkline";
import { ReasoningChain } from "./ReasoningChain";

/**
 * ReasoningDrawer — the "Why this ›" surface.
 *
 * Plan §3 + §7.5: the drawer that earns the system its trust.
 * Layered, calmly animated reveal that shows the reasoning behind
 * Atlas's pick, the projected mastery curve, the alternatives the
 * student can swap to, and the counterfactual.
 *
 * V1 council surface: when `vm.conductorReasoning` is present
 * (ATLAS_COUNCIL_SESSION_V1 ran successfully on this refresh),
 * the drawer renders the council-grade `evidenceBullets` and
 * `studentSafeExplanation` — both already lint-checked for "no agent
 * names" by `runCouncilSession`. The synthetic `ReasoningChain` (which
 * surfaces "Tactician said …", "Diagnostician said …" rows) becomes
 * the **fallback** for legacy cached plans + flag-off path. Agent
 * traces stay accessible only via the `AgentTraceJSON` nerd toggle.
 *
 * Layout (top → bottom):
 *   1a. EvidenceBullets — when conductorReasoning is present (V1)
 *   1b. ReasoningChain  — synthetic agent rows (legacy fallback)
 *   2.  PredictiveSparkline — 7-day projected curve
 *   3.  CounterfactualToggle — "what if I skip today?"
 *   4.  Alternatives — 0–2 discarded Tactician candidates with swap CTA
 *   5.  AgentTraceJSON — "for nerds" toggle (always shows full traces)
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
  const conductor = vm.conductorReasoning ?? null;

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
            {conductor ? conductor.whyThis : vm.reasoningChain.summary}
          </h2>
        </header>

        {conductor ? (
          /*
           * V1 council surface — student-safe, no agent names. Renders:
           *   - Evidence bullets (each ≤120 chars, plain English)
           *   - Longer "studentSafeExplanation" paragraph
           * Both already lint-checked by runCouncilSession before
           * persisting; nothing student-visible references the council.
           *
           * V2 — when `resources` is non-empty, also renders the
           * "Refer back to" rail (up to 3 chips). Each chunkId in
           * `resources` is already validated by runCouncilSession to
           * belong to this course's student-visible Materials in
           * READY processing state. Hidden when empty.
           */
          <section className="flex flex-col gap-4">
            {conductor.evidenceBullets.length > 0 ? (
              <ul className="flex flex-col gap-2 text-sm leading-relaxed text-foreground">
                {conductor.evidenceBullets.map((bullet, idx) => (
                  <li
                    key={`evidence-${idx}`}
                    className="flex items-start gap-2"
                  >
                    <span
                      aria-hidden
                      className="mt-2 inline-block h-1.5 w-1.5 flex-shrink-0 rounded-full bg-primary/70"
                    />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {conductor.studentSafeExplanation ? (
              <p className="text-sm leading-relaxed text-muted-foreground">
                {conductor.studentSafeExplanation}
              </p>
            ) : null}
            {conductor.resources && conductor.resources.length > 0 ? (
              <div className="flex flex-col gap-2">
                <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  Refer back to
                </h3>
                <div className="flex flex-col gap-2">
                  {conductor.resources.map((r) => (
                    <MaterialReferenceButton
                      key={r.chunkId}
                      surface="reasoning_drawer"
                      chip={{
                        chunkId: r.chunkId,
                        materialTitle: r.materialTitle,
                        pageNumber: r.pageNumber ?? undefined,
                        slideIndex: undefined,
                        displayLabel: r.displayLabel,
                      }}
                    />
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        ) : (
          /*
           * Legacy fallback — synthetic rows mined from working memory
           * + Tactician's trace. Surfaces agent names ("Tactician /
           * Diagnostician / Curator said …"). Active only when the
           * council didn't run (flag off, or council errored).
           */
          <ReasoningChain chain={vm.reasoningChain} />
        )}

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
