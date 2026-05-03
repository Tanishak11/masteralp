"use client";

import { motion } from "framer-motion";
import { AlertTriangle, ArrowRight, CheckCircle2, XCircle, Loader2, BookOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AnalysisCardData, AnalysisSection as AnalysisSectionData } from "@/lib/types/path";
import { AnalysisSection } from "./AnalysisSection";
import { ConceptChip } from "./ConceptChip";
import { MaterialReferenceButton } from "./MaterialReferenceButton";
import { MapLink } from "./MapLink";
import {
  AttemptStrategyFooter,
  type AttemptStrategyChoice,
} from "./AttemptStrategyFooter";

/**
 * AnalysisCard — the single calm card that unfolds beneath every
 * answered question. Generated per-question by 5 council agents in
 * parallel, assembled into one premium teaching surface.
 *
 * Per prior plan §4.4 ("The Analysis Card — every answer is a teaching
 * moment"):
 *   - One tasteful card, not five accordions.
 *   - Sections are typographic only — no boxes, hairline rules between.
 *   - Coach-written header.
 *   - Critic + Diagnostician produce "Why it works" / "What happened".
 *   - Pedagogue produces Tip (and Trick — null for P10 MVP).
 *   - Curator produces "Refer back to" with one citation chip.
 *   - Curator + Diagnostician produce up to three "Connects to" chips.
 *   - Diagnostician adds "Common pitfall" on wrong answers.
 *   - "Got it ›" is the only primary action.
 *
 * The card animates in with a calm `gentleSlideUp` that pairs with the
 * question prompt's rise — one liquid moment from "you submitted" to
 * "here's why".
 *
 * Loading + error states are first-class: the parent passes `loading`
 * + `error` so the card can show calm placeholders without flicker.
 */
export function AnalysisCard({
  data,
  loading,
  error,
  workedExample,
  workedExampleLoading,
  onContinue,
  onRetry,
  onAttemptStrategy,
  continueLabel = "Got it",
}: {
  data: AnalysisCardData | null;
  loading?: boolean;
  error?: string | null;
  /** Phase 10e.5 — worked-example payload from "Show me how" tap. */
  workedExample?: AnalysisSectionData | null;
  /** Phase 10e.5 — true while the worked-example fetch is in flight. */
  workedExampleLoading?: boolean;
  onContinue: () => void;
  onRetry?: () => void;
  /** Required when `data.isCorrect === false`. Receives the picked strategy. */
  onAttemptStrategy?: (choice: AttemptStrategyChoice) => void;
  continueLabel?: string;
}) {
  // Phase 10e.3 — when streaming, the header arrives first and the
  // sections fill in over a few hundred ms. We render the card as
  // soon as we have *any* data (even just a header) and let each
  // section pop in. The skeleton only shows when we have absolutely
  // nothing.
  if (loading && !data) {
    return <CardSkeleton />;
  }
  if (error && !data) {
    return <CardError error={error} onRetry={onRetry} />;
  }
  if (!data) return null;

  const isCorrect = data.isCorrect;

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
      className={cn(
        "mx-auto w-full max-w-2xl",
        "rounded-card border border-border bg-card",
        "px-6 py-5 sm:px-8 sm:py-6",
      )}
      data-correct={isCorrect}
      role="region"
      aria-label="Question analysis"
    >
      {/* Header — Coach-written, with verdict icon. */}
      <header className="flex items-start gap-3">
        <span
          className={cn(
            "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
            isCorrect
              ? "bg-progress-soft text-progress-deep"
              : "bg-momentum-soft text-momentum-deep",
          )}
        >
          {isCorrect ? (
            <CheckCircle2 className="h-5 w-5" strokeWidth={2.4} />
          ) : (
            <XCircle className="h-5 w-5" strokeWidth={2.4} />
          )}
        </span>
        <h2
          className={cn(
            "flex-1 leading-tight font-semibold tracking-tight",
            "text-[var(--type-h2)] text-ink",
          )}
        >
          {data.header}
        </h2>
      </header>

      {/* Body — section-by-section. Hairline rules separate; no boxes. */}
      <div className="mt-4">
        {/* During streaming, sections with empty textMarkdown are still
            "pending" — show a soft placeholder so the card has shape
            even before the section's agent has resolved. */}
        {data.whyOrWhatHappened.textMarkdown ? (
          <AnalysisSection
            label={isCorrect ? "Why it works" : "What happened"}
            data={data.whyOrWhatHappened}
            topRule={false}
          />
        ) : loading ? (
          <SectionPendingPlaceholder
            label={isCorrect ? "Why it works" : "What happened"}
            topRule={false}
          />
        ) : null}

        {/* Verifier self-check note. Only renders when Atlas's
            Verifier disagreed with the Diagnostician's call — a quiet
            "we're not 100% sure" cue. Pass/null cases stay invisible. */}
        {data.verifierVerdict === "flag" && (
          <p
            className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-ink-subtle"
            role="note"
            aria-label="Atlas self-check"
          >
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            Atlas double-checked this and isn&apos;t fully sure.
          </p>
        )}

        {data.tip ? (
          <AnalysisSection label="Tip" data={data.tip} />
        ) : loading ? (
          <SectionPendingPlaceholder label="Tip" />
        ) : null}

        <AnalysisSection label="Trick" data={data.trick} />

        {data.referBackTo && (
          <AnalysisSection label="Refer back to" data={data.referBackTo}>
            <div className="flex flex-wrap gap-2">
              {data.referBackTo.citationChips.map((chip) => (
                <MaterialReferenceButton key={chip.chunkId} chip={chip} />
              ))}
            </div>
          </AnalysisSection>
        )}

        {hasAnyConnects(data) && (
          <AnalysisSection label="Connects to" data={null}>
            <div className="flex flex-wrap gap-2">
              {data.connectsTo.prereqConcept && (
                <ConceptChip
                  chip={data.connectsTo.prereqConcept}
                  variant="prereq"
                />
              )}
              {data.connectsTo.downstreamConcept && (
                <ConceptChip
                  chip={data.connectsTo.downstreamConcept}
                  variant="downstream"
                />
              )}
              {data.connectsTo.examConcept && (
                <ConceptChip
                  chip={data.connectsTo.examConcept}
                  variant="exam"
                />
              )}
            </div>
          </AnalysisSection>
        )}

        {!isCorrect && (
          <AnalysisSection label="Common pitfall" data={data.commonPitfall} />
        )}
      </div>

      {/* Footer — worked example (when shown) + attempt strategies (wrong only) + primary continue. */}
      <footer className="mt-5 flex flex-col gap-4">
        {(workedExample || workedExampleLoading) && (
          <div className="border-t border-border/60 pt-4">
            <p className="mb-2 inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-thinking">
              <BookOpen className="h-3.5 w-3.5" />
              Worked example
            </p>
            {workedExampleLoading && !workedExample ? (
              <div
                className="space-y-2"
                role="status"
                aria-label="Generating worked example"
              >
                <div className="h-3 w-2/3 animate-pulse rounded-pill bg-muted" />
                <div className="h-3 w-5/6 animate-pulse rounded-pill bg-muted" />
                <div className="h-3 w-1/2 animate-pulse rounded-pill bg-muted" />
              </div>
            ) : (
              workedExample && (
                <p className="whitespace-pre-wrap text-[var(--type-body)] leading-relaxed text-ink">
                  {workedExample.textMarkdown}
                </p>
              )
            )}
          </div>
        )}

        {!isCorrect && onAttemptStrategy && (
          <AttemptStrategyFooter
            onChoose={onAttemptStrategy}
            hideExplain
          />
        )}

        <div className="flex items-center justify-between border-t border-border/60 pt-4">
          <MapLink conceptId={data.connectsTo.downstreamConcept?.conceptId ?? null} />
          <button
            type="button"
            onClick={onContinue}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-pill",
              "bg-momentum px-5 py-2 text-sm font-semibold text-white",
              "transition-all duration-150 ease-snap hover:bg-momentum-deep",
              "shadow-[var(--depth-1)] hover:shadow-[var(--depth-2)]",
            )}
            data-testid="analysis-card-continue"
          >
            {continueLabel}
            <ArrowRight className="h-4 w-4" strokeWidth={2.4} />
          </button>
        </div>
      </footer>
    </motion.section>
  );
}

// ─── Subviews ─────────────────────────────────────────────────────

function SectionPendingPlaceholder({
  label,
  topRule,
}: {
  label: string;
  topRule?: boolean;
}) {
  return (
    <section
      className={cn(
        "py-4",
        topRule !== false && "border-t border-border/60",
      )}
      data-section-pending={label.toLowerCase()}
      role="status"
      aria-label={`${label} loading`}
    >
      <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted opacity-50">
        {label}
      </p>
      <div className="space-y-2">
        <div className="h-3 w-2/3 animate-pulse rounded-pill bg-muted" />
        <div className="h-3 w-5/6 animate-pulse rounded-pill bg-muted" />
      </div>
    </section>
  );
}

function CardSkeleton() {
  return (
    <div
      className={cn(
        "mx-auto w-full max-w-2xl",
        "rounded-card border border-border bg-card",
        "px-6 py-5 sm:px-8 sm:py-6",
      )}
      role="status"
      aria-label="Atlas is thinking"
    >
      <div className="flex items-center gap-3">
        <Loader2 className="h-5 w-5 animate-spin text-thinking" />
        <p className="text-sm text-ink-muted">
          Atlas is reading your answer…
        </p>
      </div>
      <div className="mt-5 space-y-3">
        <div className="h-3 w-1/3 animate-pulse rounded-pill bg-muted" />
        <div className="h-3 w-5/6 animate-pulse rounded-pill bg-muted" />
        <div className="h-3 w-4/6 animate-pulse rounded-pill bg-muted" />
      </div>
    </div>
  );
}

function CardError({
  error,
  onRetry,
}: {
  error: string;
  onRetry?: () => void;
}) {
  return (
    <div
      className={cn(
        "mx-auto w-full max-w-2xl",
        "rounded-card border border-border bg-card",
        "px-6 py-5 sm:px-8 sm:py-6",
      )}
      role="alert"
    >
      <p className="text-sm text-ink">
        Atlas is taking a breath. {error ? `(${error})` : ""}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className={cn(
            "mt-3 inline-flex items-center gap-1.5 rounded-pill",
            "border border-border bg-card px-3 py-1.5 text-xs font-semibold text-ink",
            "hover:bg-surface-warm transition-colors duration-150 ease-snap",
          )}
        >
          Try again
        </button>
      )}
    </div>
  );
}

function hasAnyConnects(data: AnalysisCardData): boolean {
  const c = data.connectsTo;
  return !!(c.prereqConcept || c.downstreamConcept || c.examConcept);
}
