"use client";

import { RotateCcw, BookOpen, MessageCircle, Clock } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * AttemptStrategyFooter — the 4-button row that appears at the bottom
 * of the Analysis Card on a *wrong* answer.
 *
 * Per prior plan §5.7 "attempt strategies":
 *   - Try again        (one more shot, no Analysis yet — re-attempt)
 *   - Show me how      (Pedagogue serves a worked example, then re-attempt)
 *   - Explain why I'm wrong (already viewing the Analysis Card → no-op)
 *   - Skip — I'll come back (queues for spaced-repetition resurface)
 *
 * The buttons emit a single `AttemptStrategyChoice` so the parent loop
 * decides what to do (re-fetch a hint, re-submit, advance, etc.).
 *
 * Calm visual spec: no primary-CTA button hierarchy here — these are
 * peers. The student's choice is theirs alone; we don't push them
 * toward the easy path.
 */

export type AttemptStrategyChoice =
  | "try_again"
  | "show_how"
  | "explain"
  | "skip";

export function AttemptStrategyFooter({
  onChoose,
  disabled,
  /** When true, the "Explain" button is hidden because the student is
   *  already reading the Analysis Card. */
  hideExplain,
}: {
  onChoose: (choice: AttemptStrategyChoice) => void;
  disabled?: boolean;
  hideExplain?: boolean;
}) {
  return (
    <div
      className={cn(
        "border-t border-border/60 pt-4",
        "flex flex-wrap items-center gap-2",
      )}
      role="group"
      aria-label="Attempt strategies"
    >
      <FooterButton
        icon={<RotateCcw className="h-3.5 w-3.5" />}
        label="Try again"
        onClick={() => onChoose("try_again")}
        disabled={disabled}
      />
      <FooterButton
        icon={<BookOpen className="h-3.5 w-3.5" />}
        label="Show me how"
        onClick={() => onChoose("show_how")}
        disabled={disabled}
      />
      {!hideExplain && (
        <FooterButton
          icon={<MessageCircle className="h-3.5 w-3.5" />}
          label="Explain"
          onClick={() => onChoose("explain")}
          disabled={disabled}
        />
      )}
      <FooterButton
        icon={<Clock className="h-3.5 w-3.5" />}
        label="I'll come back"
        onClick={() => onChoose("skip")}
        disabled={disabled}
        muted
      />
    </div>
  );
}

function FooterButton({
  icon,
  label,
  onClick,
  disabled,
  muted,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  muted?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-pill px-3 py-1.5",
        "text-xs font-semibold transition-all duration-150 ease-snap",
        "border border-border bg-card text-ink",
        "hover:border-ink/30 hover:bg-surface-warm",
        "disabled:pointer-events-none disabled:opacity-50",
        muted && "text-ink-muted",
      )}
    >
      {icon}
      {label}
    </button>
  );
}
