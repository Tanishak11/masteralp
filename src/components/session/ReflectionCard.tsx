"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";
import type { JourneyBlockKind } from "@/lib/types/path";
import {
  MemoryApprovalCard,
  type MemoryCandidate,
} from "@/components/session/MemoryApprovalCard";

/**
 * ReflectionCard — Phase 12 (P12/1 + 2/3 + 3/3).
 *
 * The end-of-session recap. Stack:
 *   - recap stats         (P12/1 — /recap endpoint)
 *   - memory-approval     (P12/2 — /memory-candidates + /memory-approve)
 *   - tomorrow preview    (P12/3 — /tomorrow-preview)
 *   - Wrap-up CTA — submits approved memories then advances the
 *     orchestrator's reflection block.
 */

type RecapPerBlock = {
  kind: JourneyBlockKind;
  label: string;
  answered: number;
  correct: number;
  accuracyPct: number | null;
};

type RecapResponse = {
  topicName: string;
  totalQuestions: number;
  correctCount: number;
  accuracyPct: number;
  durationMs: number;
  perBlock: RecapPerBlock[];
};

export function ReflectionCard({
  sessionId,
  topicName,
  ctaLabel = "Wrap up",
  onContinue,
}: {
  sessionId: string;
  /** Fallback label while the recap fetch is in flight. */
  topicName: string;
  ctaLabel?: string;
  onContinue: () => void | Promise<void>;
}) {
  const [recap, setRecap] = useState<RecapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [approved, setApproved] = useState<MemoryCandidate[]>([]);
  const [tomorrow, setTomorrow] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/mastery-path/session/v3/${sessionId}/recap`,
        );
        if (!res.ok) return;
        const data = (await res.json()) as RecapResponse;
        if (!cancelled) setRecap(data);
      } catch {
        // Silent — the card degrades to the topic-only header.
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  // P12 3/3 — tomorrow preview. Cheap server pick (spaced-repetition
  // queue → fallback to current topic). Failures degrade silently.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/mastery-path/session/v3/${sessionId}/tomorrow-preview`,
        );
        if (!res.ok) return;
        const data = (await res.json()) as { sentence: string };
        if (!cancelled) setTomorrow(data.sentence);
      } catch {
        // Silent — TomorrowPreview line just won't render.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const handleApprovedChange = useCallback((next: MemoryCandidate[]) => {
    setApproved(next);
  }, []);

  async function handleContinue() {
    if (pending) return;
    setPending(true);
    try {
      // Persist approved memories before advancing. Failures are
      // non-blocking — wrap-up should never trap the student.
      if (approved.length > 0) {
        await fetch(
          `/api/mastery-path/session/v3/${sessionId}/memory-approve`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ approved }),
          },
        ).catch(() => {});
      }
      await onContinue();
    } finally {
      setPending(false);
    }
  }

  const headline = recap && recap.totalQuestions > 0
    ? buildHeadline(recap.accuracyPct)
    : "Today, you got better.";
  const subhead = recap
    ? buildSubhead(recap)
    : `A short pause to look back at ${topicName}.`;

  return (
    <div
      className="mx-auto w-full max-w-xl space-y-8 text-center"
      data-testid="reflection-card"
    >
      <div className="space-y-2">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          Wrap-up
        </p>
        <h1 className="text-[var(--type-h2)] font-semibold leading-tight tracking-tight text-ink">
          {headline}
        </h1>
        <p className="text-sm leading-relaxed text-ink-muted">{subhead}</p>
      </div>

      {loading ? (
        <div className="flex justify-center py-2">
          <Loader2 className="h-4 w-4 animate-spin text-ink-muted" />
        </div>
      ) : recap ? (
        <RecapStats recap={recap} />
      ) : null}

      <MemoryApprovalCard
        sessionId={sessionId}
        onApprovedChange={handleApprovedChange}
      />

      {tomorrow ? (
        <div className="rounded-card border border-border bg-card px-4 py-3 text-center">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
            Tomorrow
          </p>
          <p className="mt-1 text-sm leading-relaxed text-ink">{tomorrow}</p>
        </div>
      ) : null}

      <div className="flex justify-center">
        <button
          type="button"
          onClick={handleContinue}
          disabled={pending}
          className={cn(
            "inline-flex items-center gap-2 rounded-pill",
            "bg-momentum px-5 py-3 text-sm font-bold text-white",
            "shadow-[var(--depth-1)]",
            "transition-all duration-150 ease-snap hover:bg-momentum-deep",
            "disabled:pointer-events-none disabled:opacity-50",
          )}
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : ctaLabel}
        </button>
      </div>

    </div>
  );
}

function RecapStats({ recap }: { recap: RecapResponse }) {
  const minutes = Math.max(1, Math.round(recap.durationMs / 60_000));
  const doingBlocks = recap.perBlock.filter((b) => b.answered > 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-3">
        <Stat
          label="Answered"
          value={recap.totalQuestions.toString()}
        />
        <Stat
          label="Correct"
          value={`${recap.correctCount}/${recap.totalQuestions || 0}`}
        />
        <Stat label="Time" value={`${minutes}m`} />
      </div>

      {doingBlocks.length > 0 ? (
        <div className="space-y-2 text-left">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
            Per block
          </p>
          {doingBlocks.map((b) => (
            <BlockBar key={b.kind} block={b} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-card border border-border bg-card px-3 py-3">
      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
        {label}
      </p>
      <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
        {value}
      </p>
    </div>
  );
}

function BlockBar({ block }: { block: RecapPerBlock }) {
  const pct = block.accuracyPct ?? 0;
  const tone =
    pct >= 75
      ? "bg-emerald-500"
      : pct >= 50
        ? "bg-amber-500"
        : "bg-rose-500";
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px] text-ink-muted">
        <span className="font-semibold capitalize">{block.label}</span>
        <span className="tabular-nums">
          {block.correct}/{block.answered} · {pct}%
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-border/40">
        <div
          className={cn("h-full transition-all duration-500", tone)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function buildHeadline(accuracyPct: number): string {
  if (accuracyPct >= 90) return "You crushed it.";
  if (accuracyPct >= 75) return "Solid work today.";
  if (accuracyPct >= 50) return "Today, you got better.";
  if (accuracyPct >= 25) return "Tough one — but you stayed in it.";
  return "Showing up was the work today.";
}

function buildSubhead(recap: RecapResponse): string {
  const minutes = Math.max(1, Math.round(recap.durationMs / 60_000));
  if (recap.totalQuestions === 0) {
    return `${minutes} minutes on ${recap.topicName}. Wrap up when you're ready.`;
  }
  return `${recap.correctCount} of ${recap.totalQuestions} on ${recap.topicName}, in ${minutes} minutes.`;
}
