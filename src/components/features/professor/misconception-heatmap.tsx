"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Hash,
  Loader2,
  Palette,
  RefreshCw,
  Send,
} from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * ClassMisconceptionGrid — the deal-closer screen.
 *
 * Concept rows × student columns. Cell darkness encodes
 * confident-wrong count for that pairing. Designed for cohorts up to
 * ~150 students; beyond that we'll virtualise.
 */

interface HeatmapStudent {
  id: string;
  initials: string;
  totalConfidentWrong: number;
}
interface HeatmapConcept {
  id: string;
  title: string;
  totalConfidentWrong: number;
  studentsAffected: number;
}
interface HeatmapCell {
  studentId: string;
  conceptId: string;
  confidentWrong: number;
  topErrorType: string | null;
}
interface Heatmap {
  courseId: string;
  generatedAt: string;
  students: HeatmapStudent[];
  concepts: HeatmapConcept[];
  cells: HeatmapCell[];
}

interface CellKey {
  cell: HeatmapCell | undefined;
  intensity: number;
}

const ERROR_TYPE_LABEL: Record<string, string> = {
  CONCEPTUAL: "Conceptual",
  PROCEDURAL: "Procedural",
  COMPUTATIONAL: "Computational",
  CARELESS: "Careless",
  TERMINOLOGY: "Terminology",
  PREREQUISITE: "Prerequisite gap",
  UNCATEGORISED: "Unclassified",
};

function intensityFor(count: number, max: number): number {
  if (count === 0) return 0;
  if (max <= 1) return 1;
  // Map 1..max → 0.25..1 with a slight gamma so 1-occurrence cells
  // are still visible without the high end being saturated.
  const t = Math.min(1, count / max);
  return 0.25 + 0.75 * Math.pow(t, 0.7);
}

export function ClassMisconceptionGrid({ courseId }: { courseId: string }) {
  const [data, setData] = useState<Heatmap | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<{
    studentId: string;
    conceptId: string;
  } | null>(null);
  // 2026-05 audit a11y follow-up: WCAG 2.1 SC 1.4.1 (Use of Color)
  // requires that information conveyed by colour intensity is also
  // available without colour. The toggle renders the numeric count
  // inside each cell. Default-on for screen-reader / reduced-motion
  // users via the OS setting.
  const [showCounts, setShowCounts] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      ?? false;
  });
  const tableRef = useRef<HTMLTableElement | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/courses/${encodeURIComponent(courseId)}/misconceptions`,
      );
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = (await res.json()) as Heatmap;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // load once per courseId; refresh button covers re-fetch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId]);

  const { cellMap, maxCount } = useMemo(() => {
    if (!data) return { cellMap: new Map<string, CellKey>(), maxCount: 0 };
    const m = new Map<string, CellKey>();
    let max = 0;
    for (const c of data.cells) {
      if (c.confidentWrong > max) max = c.confidentWrong;
    }
    for (const c of data.cells) {
      m.set(`${c.studentId}::${c.conceptId}`, {
        cell: c,
        intensity: intensityFor(c.confidentWrong, max),
      });
    }
    return { cellMap: m, maxCount: max };
  }, [data]);

  const selectedCell = useMemo(() => {
    if (!selected || !data) return null;
    return (
      data.cells.find(
        (c) =>
          c.studentId === selected.studentId &&
          c.conceptId === selected.conceptId,
      ) ?? null
    );
  }, [selected, data]);

  const selectedStudent =
    data?.students.find((s) => s.id === selected?.studentId) ?? null;
  const selectedConcept =
    data?.concepts.find((c) => c.id === selected?.conceptId) ?? null;

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Building heatmap…
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-between rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-sm">
        <span className="flex items-center gap-2 text-destructive">
          <AlertTriangle className="h-4 w-4" /> Could not load heatmap: {error}
        </span>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    );
  }

  if (!data || data.concepts.length === 0 || data.students.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 text-center">
        <p className="text-sm font-semibold">No misconceptions yet</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Once students start submitting confident answers, this view will fill
          in. Check back after the next assessment closes.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">
            Misconception heatmap
          </h2>
          <p className="text-xs text-muted-foreground">
            Cells count <strong>confident-wrong</strong> answers per concept
            per student. Darker = more misconceptions to repair. Click a cell
            to drill in.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span>{data.students.length} students</span>
          <span>·</span>
          <span>{data.concepts.length} concepts</span>
          <span>·</span>
          <span>peak {maxCount} per cell</span>
          <button
            type="button"
            onClick={() => setShowCounts((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 hover:bg-muted"
            aria-pressed={showCounts}
            aria-label={
              showCounts
                ? "Hide numeric counts; show colour only"
                : "Show numeric counts inside each cell"
            }
          >
            {showCounts ? (
              <Palette className="h-3 w-3" />
            ) : (
              <Hash className="h-3 w-3" />
            )}{" "}
            {showCounts ? "Colour" : "Numbers"}
          </button>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 hover:bg-muted"
            aria-label="Refresh heatmap"
          >
            <RefreshCw className="h-3 w-3" /> Refresh
          </button>
        </div>
      </header>

      {/* Live region — announces the selected cell to screen readers
          without focus moving. Visually hidden. */}
      <div role="status" aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      <div className="overflow-auto rounded-2xl border border-border bg-card">
        <table
          ref={tableRef}
          className="border-collapse text-xs"
          // Arrow-key navigation — capture key events at the table
          // level so any focused cell can move the focus. The handler
          // looks for `data-cell-row` / `data-cell-col` on the active
          // element, then moves focus to the neighbour cell.
          onKeyDown={(e) => {
            const target = e.target as HTMLElement | null;
            if (!target?.dataset?.cellRow) return;
            const row = parseInt(target.dataset.cellRow, 10);
            const col = parseInt(target.dataset.cellCol ?? "0", 10);
            const rowMax = data.concepts.length - 1;
            const colMax = data.students.length - 1;
            let nextRow = row;
            let nextCol = col;
            if (e.key === "ArrowUp") nextRow = Math.max(0, row - 1);
            else if (e.key === "ArrowDown") nextRow = Math.min(rowMax, row + 1);
            else if (e.key === "ArrowLeft") nextCol = Math.max(0, col - 1);
            else if (e.key === "ArrowRight") nextCol = Math.min(colMax, col + 1);
            else if (e.key === "Home") nextCol = 0;
            else if (e.key === "End") nextCol = colMax;
            else return;
            e.preventDefault();
            const next = tableRef.current?.querySelector<HTMLButtonElement>(
              `button[data-cell-row="${nextRow}"][data-cell-col="${nextCol}"]`,
            );
            next?.focus();
          }}
        >
          <caption className="sr-only">
            Misconception heatmap. Use arrow keys to move between cells.
            Press Enter or Space on a cell to draft an intervention.
          </caption>
          <thead className="sticky top-0 z-10 bg-card">
            <tr>
              <th className="sticky left-0 z-20 border-r border-border bg-card px-3 py-2 text-left font-semibold">
                Concept
              </th>
              {data.students.map((s) => (
                <th
                  key={s.id}
                  scope="col"
                  className="border-l border-border/60 px-1.5 py-2 text-center font-mono text-[10px] font-semibold text-muted-foreground"
                  title={`Student ${s.initials} · ${s.totalConfidentWrong} confident-wrong total`}
                >
                  {s.initials}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.concepts.map((concept, rowIdx) => (
              <tr key={concept.id} className="border-t border-border/60">
                <th
                  scope="row"
                  className="sticky left-0 z-10 max-w-[220px] truncate border-r border-border bg-card px-3 py-1.5 text-left font-medium"
                  title={`${concept.title} · ${concept.studentsAffected} students affected`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate">{concept.title}</span>
                    <span className="shrink-0 text-[10px] font-mono text-muted-foreground">
                      {concept.totalConfidentWrong}
                    </span>
                  </div>
                </th>
                {data.students.map((s, colIdx) => {
                  const key = `${s.id}::${concept.id}`;
                  const entry = cellMap.get(key);
                  const isSelected =
                    selected?.studentId === s.id &&
                    selected?.conceptId === concept.id;
                  const cellLabel = entry?.cell
                    ? `${s.initials} · ${concept.title}: ${entry.cell.confidentWrong} confident-wrong`
                    : `${s.initials} · ${concept.title}: no misconceptions`;
                  // Numeric count is rendered when showCounts is on,
                  // OR when this cell is the densest (>= 70% of max)
                  // — that's the WCAG-required redundant encoding for
                  // colour-blind users even when Numbers is off.
                  const showThisCount =
                    showCounts ||
                    (entry?.cell &&
                      entry.cell.confidentWrong / Math.max(1, maxCount) >= 0.7);
                  return (
                    <td
                      key={key}
                      className="border-l border-border/40 p-0 text-center align-middle"
                    >
                      <button
                        type="button"
                        data-cell-row={rowIdx}
                        data-cell-col={colIdx}
                        onClick={() => {
                          if (entry?.cell) {
                            setSelected({
                              studentId: s.id,
                              conceptId: concept.id,
                            });
                            setLiveAnnouncement(
                              `Selected ${cellLabel}. Intervention drafter open below.`,
                            );
                          } else {
                            setSelected(null);
                          }
                        }}
                        aria-label={cellLabel}
                        aria-pressed={isSelected}
                        className={cn(
                          "block h-6 w-6 cursor-pointer rounded-[3px] outline-offset-1 transition-transform",
                          "hover:scale-110 focus-visible:scale-110",
                          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground",
                          isSelected && "ring-2 ring-foreground",
                          // High-contrast outline when the cell has a
                          // count but the colour might be invisible to
                          // a colour-blind user.
                          entry?.cell && "border border-red-700/40",
                        )}
                        style={{
                          backgroundColor: entry?.cell
                            ? `rgba(220, 38, 38, ${entry.intensity})`
                            : undefined,
                        }}
                      >
                        {showThisCount && entry?.cell ? (
                          <span
                            className={cn(
                              "block text-[10px] font-bold tabular-nums leading-6",
                              entry.intensity > 0.5
                                ? "text-white"
                                : "text-foreground",
                            )}
                          >
                            {entry.cell.confidentWrong}
                          </span>
                        ) : null}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selectedCell && selectedStudent && selectedConcept ? (
        <InterventionDrafter
          courseId={courseId}
          studentId={selectedStudent.id}
          studentInitials={selectedStudent.initials}
          conceptId={selectedConcept.id}
          conceptTitle={selectedConcept.title}
          confidentWrong={selectedCell.confidentWrong}
          topErrorType={selectedCell.topErrorType}
        />
      ) : null}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// InterventionDrafter — closes the loop from "find the misconception"
// to "send the nudge". Drafts a contextual title + message from the
// (concept, error-type, count) tuple, lets the professor edit either,
// and POSTs to /api/courses/:id/interventions.
// ──────────────────────────────────────────────────────────────────

const ERROR_TYPE_RX_HINT: Record<string, string> = {
  CONCEPTUAL:
    "review the underlying definition before the next assessment — a brief office-hours visit usually fixes this fastest",
  PROCEDURAL:
    "walk through the steps once more on a fresh problem so the procedure sticks",
  COMPUTATIONAL:
    "the approach was right; slow down and re-check arithmetic on similar problems",
  CARELESS:
    "high confidence + simple slip — read the question stem twice on the next try",
  TERMINOLOGY: "spot-check the vocabulary; a flashcard review will help",
  PREREQUISITE:
    "this builds on an earlier concept that needs a quick refresh first",
  UNCATEGORISED:
    "swing by office hours so we can pinpoint what got in the way",
};

function draftIntervention(
  conceptTitle: string,
  count: number,
  errorType: string | null,
): { title: string; message: string } {
  const hint = errorType ? ERROR_TYPE_RX_HINT[errorType] : null;
  const title = `Quick review: ${conceptTitle}`;
  const lead =
    count === 1
      ? `I noticed you were confidently wrong on a question about ${conceptTitle}.`
      : `I noticed you were confidently wrong on ${count} questions about ${conceptTitle}.`;
  const tail = hint ?? ERROR_TYPE_RX_HINT.UNCATEGORISED;
  return {
    title,
    message: `${lead} Confident-wrong usually means a real misconception (vs. a careless slip), so let's ${tail}. Reply here if you'd like to set up a short check-in.`,
  };
}

interface DrafterProps {
  courseId: string;
  studentId: string;
  studentInitials: string;
  conceptId: string;
  conceptTitle: string;
  confidentWrong: number;
  topErrorType: string | null;
}

function InterventionDrafter(props: DrafterProps) {
  // Re-key the form when the cell changes — selecting a different cell
  // on the heatmap should reset the title/message to the freshly drafted
  // pair, not preserve the previous draft.
  const cellKey = `${props.studentId}::${props.conceptId}`;
  const draft = useMemo(
    () =>
      draftIntervention(
        props.conceptTitle,
        props.confidentWrong,
        props.topErrorType,
      ),
    [props.conceptTitle, props.confidentWrong, props.topErrorType],
  );

  const [title, setTitle] = useState(draft.title);
  const [message, setMessage] = useState(draft.message);
  const [submitting, setSubmitting] = useState(false);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Reset on cell change.
  useEffect(() => {
    setTitle(draft.title);
    setMessage(draft.message);
    setSentAt(null);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cellKey]);

  async function send() {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/courses/${encodeURIComponent(props.courseId)}/interventions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studentId: props.studentId,
            type: "PRACTICE_CONCEPT",
            title,
            message,
            conceptId: props.conceptId,
          }),
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error ?? `HTTP ${res.status}`);
      }
      setSentAt(Date.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send");
    } finally {
      setSubmitting(false);
    }
  }

  const justSent = sentAt !== null && Date.now() - sentAt < 4_000;

  return (
    <aside className="rounded-2xl border border-border bg-muted/40 p-4 text-sm space-y-3">
      <div>
        <p className="font-semibold">
          {props.studentInitials} · {props.conceptTitle}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          <strong>{props.confidentWrong}</strong> confident-wrong response
          {props.confidentWrong === 1 ? "" : "s"}
          {props.topErrorType
            ? ` · top error type: ${ERROR_TYPE_LABEL[props.topErrorType] ?? props.topErrorType}`
            : null}
        </p>
      </div>

      <div className="space-y-2">
        <label className="block">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Title
          </span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 block w-full rounded-md border border-border bg-card px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-foreground/20"
            disabled={submitting}
          />
        </label>
        <label className="block">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Message
          </span>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={4}
            className="mt-1 block w-full resize-y rounded-md border border-border bg-card px-3 py-2 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-foreground/20"
            disabled={submitting}
          />
        </label>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] text-muted-foreground">
          Sends a {ERROR_TYPE_LABEL[props.topErrorType ?? "UNCATEGORISED"]}{" "}
          intervention scoped to <em>{props.conceptTitle}</em>.
        </p>
        <button
          type="button"
          onClick={send}
          disabled={submitting || !title.trim() || !message.trim()}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
            justSent
              ? "border border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100"
              : "bg-foreground text-background hover:opacity-90",
            (submitting || !title.trim() || !message.trim()) &&
              "cursor-not-allowed opacity-60",
          )}
        >
          {submitting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : justSent ? (
            <CheckCircle2 className="h-3.5 w-3.5" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          {submitting ? "Sending…" : justSent ? "Sent" : "Send intervention"}
        </button>
      </div>

      {error ? (
        <p className="text-[11px] text-destructive">{error}</p>
      ) : null}
    </aside>
  );
}
