"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, Pencil, X } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * MemoryApprovalCard — Phase 12 P12/2.
 *
 * Renders the 0–N memory candidates Atlas distilled from the session
 * (via `/memory-candidates`) and lets the student approve / edit /
 * reject each. Approved (incl. edited) entries are reported up via
 * `onApprovedChange` so the parent (ReflectionCard) can submit them
 * inside its single "Wrap up" action.
 *
 * The card never persists by itself — the writes happen when
 * ReflectionCard's wrap-up calls `/memory-approve`.
 */

export type MemoryCandidateType =
  | "MISCONCEPTION"
  | "PREFERENCE"
  | "GOAL"
  | "FACT"
  | "BEHAVIOR";

export type MemoryCandidate = {
  type: MemoryCandidateType;
  content: string;
};

type RowState = MemoryCandidate & {
  status: "approved" | "rejected";
  editing: boolean;
};

export function MemoryApprovalCard({
  sessionId,
  onApprovedChange,
}: {
  sessionId: string;
  /** Called whenever the approved set changes (add / edit / reject). */
  onApprovedChange?: (approved: MemoryCandidate[]) => void;
}) {
  const [rows, setRows] = useState<RowState[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // AbortController-based cleanup: cancelling the request both stops
    // the in-flight fetch and lets the catch branch swallow the abort
    // silently. Avoids the "fired ref + cancelled flag" pattern that
    // left loading=true forever when React Strict Mode's double-invoke
    // cancelled the first run before its finally block could clear it.
    const ctrl = new AbortController();
    (async () => {
      try {
        const res = await fetch(
          `/api/mastery-path/session/v3/${sessionId}/memory-candidates`,
          { method: "POST", signal: ctrl.signal },
        );
        if (!res.ok) {
          setError("Could not generate memory candidates this round.");
          setLoading(false);
          return;
        }
        const data = (await res.json()) as { candidates: MemoryCandidate[] };
        setRows(
          data.candidates.map((c) => ({
            ...c,
            status: "approved" as const,
            editing: false,
          })),
        );
        setLoading(false);
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        setError("Could not generate memory candidates this round.");
        setLoading(false);
      }
    })();
    return () => ctrl.abort();
  }, [sessionId]);

  // Notify parent whenever approved set changes.
  useEffect(() => {
    if (!onApprovedChange) return;
    const approved = rows
      .filter((r) => r.status === "approved" && r.content.trim().length >= 3)
      .map((r) => ({ type: r.type, content: r.content.trim() }));
    onApprovedChange(approved);
  }, [rows, onApprovedChange]);

  if (loading) {
    return (
      <div className="rounded-card border border-border bg-card px-4 py-5">
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Distilling what's worth remembering…
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-card border border-border bg-card px-4 py-3 text-sm text-ink-muted">
        {error}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-card border border-border bg-card px-4 py-3 text-sm text-ink-muted">
        Nothing new worth remembering from this session — that&apos;s a fine
        outcome.
      </div>
    );
  }

  return (
    <div className="space-y-3 text-left">
      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
        Worth remembering
      </p>
      {rows.map((row, i) => (
        <Row
          key={`${row.type}-${i}`}
          row={row}
          onChange={(next) =>
            setRows((rs) => rs.map((r, j) => (j === i ? next : r)))
          }
        />
      ))}
    </div>
  );
}

function Row({
  row,
  onChange,
}: {
  row: RowState;
  onChange: (r: RowState) => void;
}) {
  const tone = TYPE_TONE[row.type] ?? "bg-ink/5 text-ink";
  const isRejected = row.status === "rejected";

  return (
    <div
      className={cn(
        "rounded-card border bg-card px-3 py-3",
        isRejected ? "border-dashed border-border opacity-60" : "border-border",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span
          className={cn(
            "rounded-pill px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
            tone,
          )}
        >
          {LABELS[row.type]}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              onChange({ ...row, editing: !row.editing, status: "approved" })
            }
            aria-label={row.editing ? "Done editing" : "Edit"}
            className="rounded-pill border border-border px-2 py-1 text-[11px] font-semibold text-ink-muted hover:text-ink"
          >
            <Pencil className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...row,
                status: isRejected ? "approved" : "rejected",
                editing: false,
              })
            }
            aria-label={isRejected ? "Re-add" : "Remove"}
            className={cn(
              "rounded-pill border px-2 py-1 text-[11px] font-semibold",
              isRejected
                ? "border-momentum text-momentum hover:bg-momentum/10"
                : "border-border text-ink-muted hover:text-rose-700 hover:border-rose-300",
            )}
          >
            {isRejected ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
          </button>
        </div>
      </div>
      {row.editing && !isRejected ? (
        <textarea
          value={row.content}
          onChange={(e) => onChange({ ...row, content: e.target.value })}
          rows={2}
          maxLength={280}
          className={cn(
            "mt-2 w-full resize-none rounded-card border border-border bg-card",
            "px-2 py-2 text-sm leading-snug text-ink",
            "focus:border-momentum focus:outline-none",
          )}
        />
      ) : (
        <p
          className={cn(
            "mt-2 text-sm leading-snug",
            isRejected ? "text-ink-subtle line-through" : "text-ink",
          )}
        >
          {row.content}
        </p>
      )}
    </div>
  );
}

const LABELS: Record<MemoryCandidateType, string> = {
  MISCONCEPTION: "Misconception",
  PREFERENCE: "Preference",
  GOAL: "Goal",
  FACT: "Fact",
  BEHAVIOR: "Behavior",
};

const TYPE_TONE: Record<MemoryCandidateType, string> = {
  MISCONCEPTION: "bg-rose-500/10 text-rose-700",
  PREFERENCE: "bg-momentum/10 text-momentum",
  GOAL: "bg-emerald-500/10 text-emerald-700",
  FACT: "bg-ink/5 text-ink",
  BEHAVIOR: "bg-amber-500/10 text-amber-700",
};
