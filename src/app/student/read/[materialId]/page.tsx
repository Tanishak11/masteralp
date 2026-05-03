"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Check,
  HelpCircle,
  Loader2,
  MessageSquare,
  PenLine,
  Sparkles,
} from "lucide-react";

import { logger } from "@/lib/logger";
import { cn } from "@/lib/utils";

/**
 * /student/read/[materialId] — Phase 23 (Pillar 5) P-read/1.
 *
 * Read-Along — Atlas reads with you. Plan §4.5: a reading viewer
 * built on the existing MaterialChunk infrastructure (no new
 * ingestion needed). Students who annotate while reading retain
 * 30%+ more (Hartley 1998).
 *
 * This first slice ships the bare reader surface: title +
 * course-context header, then the full ordered chunk list with
 * section-heading break rules + page-number badges. The chunks
 * already exist; this page just renders them with calm typography.
 *
 * Follow-on slices:
 *   - P-read/2 — highlight-to-act selection menu  ← LANDED below
 *   - P-read/3 — "I'm confused" tutor seed → /tutor/lost  ← LANDED below
 *   - P-read/3.1 — "Explain" + "Quiz me" tutor seeds  ← LANDED below
 *   - P-read/4 — "Try this yourself" on worked-examples  ← LANDED below
 *   - P-read/5 — MaterialEngagementEvent dwell-tracking beacon  ← LANDED below
 */

type HighlightSelection = {
  text: string;
  chunkIndex: number;
  /** Pixel position of the bottom-center of the selection rect; the
   *  menu anchors a few pixels below this point in client coordinates. */
  anchorX: number;
  anchorY: number;
};

type Chunk = {
  id: string;
  chunkIndex: number;
  text: string;
  pageNumber: number | null;
  sectionTitle: string | null;
  headingPath: string | null;
  /** Phase 23 P-read/4 — server-side heuristic flag. When true, an
   *  inline "Try this yourself" CTA renders under the chunk. */
  isWorkedExample?: boolean;
};

type LoadResponse =
  | {
      ok: true;
      material: {
        id: string;
        title: string;
        courseId: string | null;
        courseTitle: string | null;
      };
      chunks: Chunk[];
    }
  | { ok: false; reason: "not_found" | "not_enrolled" };

export default function ReadAlongPage({
  params,
}: {
  params: Promise<{ materialId: string }>;
}) {
  const { materialId } = use(params);
  const [data, setData] = useState<LoadResponse | null>(null);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch(`/api/student/read/${materialId}`);
        if (unmounted) return;
        const json = (await res.json()) as LoadResponse;
        if (unmounted) return;
        setData(json);
      } catch {
        if (!unmounted) {
          setData({ ok: false, reason: "not_found" });
        }
      }
    })();
    return () => {
      unmounted = true;
    };
  }, [materialId]);

  // Compute section break rows up-front so render stays linear.
  // A section break is emitted when the chunk's sectionTitle differs
  // from the previous chunk's (case-insensitive trim) and is non-empty.
  const sectioned = useMemo(() => {
    if (!data || !data.ok) return [];
    let lastSection: string | null = null;
    return data.chunks.map((c) => {
      const normalized = c.sectionTitle?.trim() ?? "";
      const isBreak =
        normalized.length > 0 &&
        normalized.toLowerCase() !== (lastSection ?? "").toLowerCase();
      if (isBreak) lastSection = normalized;
      return { chunk: c, isBreak };
    });
  }, [data]);

  if (!data) {
    return (
      <main className="flex min-h-screen items-center justify-center px-5 py-10">
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Opening the reader…
        </div>
      </main>
    );
  }

  if (!data.ok) {
    return <LoadError reason={data.reason} />;
  }

  const { material, chunks } = data;

  if (chunks.length === 0) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
        <BackLink />
        <Header material={material} />
        <p className="mt-6 text-sm leading-relaxed text-ink-muted">
          This material hasn't been chunked yet. Once the upload
          pipeline finishes, the reader will fill in.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
      <BackLink />
      <Header material={material} />

      <article className="mt-8 space-y-6" data-testid="read-article">
        {sectioned.map(({ chunk, isBreak }) => (
          <div key={chunk.id}>
            {isBreak ? (
              <h2
                className="mb-3 mt-6 text-[var(--type-h3)] font-semibold tracking-tight text-ink first:mt-0"
                data-testid="read-section-heading"
              >
                {chunk.sectionTitle}
              </h2>
            ) : null}
            <div
              className="rounded-card border border-border bg-card px-5 py-4 sm:px-6 sm:py-5"
              data-testid="read-chunk"
              data-chunk-index={chunk.chunkIndex}
              data-chunk-id={chunk.id}
            >
              <ChunkMeta chunk={chunk} />
              <p className="whitespace-pre-wrap text-[15px] leading-7 text-ink">
                {chunk.text}
              </p>
              {chunk.isWorkedExample ? (
                <TryThisYourselfCta
                  chunkText={chunk.text}
                  chunkIndex={chunk.chunkIndex}
                  courseId={material.courseId}
                  sectionTitle={chunk.sectionTitle}
                />
              ) : null}
            </div>
          </div>
        ))}
      </article>

      <HighlightToActLayer
        materialId={material.id}
        courseId={material.courseId}
      />

      <DwellTracker materialId={material.id} />

      <p className="mt-10 text-[11px] text-ink-subtle">
        {chunks.length} chunk{chunks.length === 1 ? "" : "s"} ·
        "Try this yourself" on worked-examples lands in a follow-on slice.
      </p>
    </main>
  );
}

// ─── Subcomponents ──────────────────────────────────────────────

function Header({
  material,
}: {
  material: {
    id: string;
    title: string;
    courseId: string | null;
    courseTitle: string | null;
  };
}) {
  return (
    <header>
      <p className="mb-2 inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-momentum">
        <BookOpen className="h-3 w-3" aria-hidden />
        Reading
      </p>
      <h1 className="text-[var(--type-h1)] font-semibold leading-tight tracking-tight text-ink">
        {material.title}
      </h1>
      {material.courseTitle ? (
        <p className="mt-2 text-sm text-ink-muted">{material.courseTitle}</p>
      ) : null}
    </header>
  );
}

function ChunkMeta({ chunk }: { chunk: Chunk }) {
  // Suppress the meta row entirely when there's nothing useful to
  // show — keeps the read view calm on materials without page numbers
  // or section paths.
  const havePage = typeof chunk.pageNumber === "number";
  const havePath =
    chunk.headingPath !== null &&
    chunk.headingPath.trim().length > 0 &&
    chunk.headingPath.trim() !== chunk.sectionTitle?.trim();
  if (!havePage && !havePath) return null;
  return (
    <p className="mb-2 flex items-baseline gap-2 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
      {havePage ? <span>Page {chunk.pageNumber}</span> : null}
      {havePage && havePath ? <span aria-hidden>·</span> : null}
      {havePath ? <span className="lowercase tracking-normal text-ink-subtle/80">{chunk.headingPath}</span> : null}
    </p>
  );
}

function BackLink() {
  return (
    <Link
      href="/student/dashboard"
      className="mb-6 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
    >
      <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
      Back
    </Link>
  );
}

// ─── Highlight-to-act layer (P-read/2) ─────────────────────────

const NOTEBOOK_LINE_MAX = 800;
const SELECTION_MIN_CHARS = 4;

type SaveState =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "success" }
  | { kind: "error"; message: string };

function HighlightToActLayer({
  materialId,
  courseId,
}: {
  materialId: string;
  courseId: string | null;
}) {
  const router = useRouter();
  const [selection, setSelection] = useState<HighlightSelection | null>(null);
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const menuRef = useRef<HTMLDivElement | null>(null);

  // Selection capture: walk up from the focus node to find a chunk
  // ancestor (the data-chunk-index attribute is the canonical anchor).
  const captureSelection = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return null;
    const text = sel.toString().trim();
    if (text.length < SELECTION_MIN_CHARS) return null;

    const anchorNode = sel.anchorNode;
    if (!anchorNode) return null;
    const startEl =
      anchorNode.nodeType === Node.ELEMENT_NODE
        ? (anchorNode as Element)
        : anchorNode.parentElement;
    if (!startEl) return null;
    const chunkEl = startEl.closest<HTMLElement>("[data-chunk-index]");
    if (!chunkEl) return null;
    const idxAttr = chunkEl.getAttribute("data-chunk-index");
    if (idxAttr === null) return null;
    const chunkIndex = Number.parseInt(idxAttr, 10);
    if (!Number.isFinite(chunkIndex)) return null;

    // Anchor the menu at the bottom-center of the selection rect.
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return null;
    return {
      text,
      chunkIndex,
      anchorX: rect.left + rect.width / 2,
      anchorY: rect.bottom,
    } satisfies HighlightSelection;
  }, []);

  // Wire selection events to the page's chunk article only — random
  // selections in the chrome (header, footer) shouldn't pop the menu.
  useEffect(() => {
    function onMouseUp() {
      // Defer one frame so getSelection() reflects the just-finished drag.
      window.requestAnimationFrame(() => {
        const next = captureSelection();
        if (next) {
          setSelection(next);
          setSaveState({ kind: "idle" });
        }
      });
    }
    function onSelectionChange() {
      const sel = window.getSelection();
      // Auto-dismiss when the selection is cleared (e.g. user clicks elsewhere).
      if (!sel || sel.isCollapsed) {
        setSelection((prev) => (prev ? null : prev));
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSelection(null);
    }
    document.addEventListener("mouseup", onMouseUp);
    document.addEventListener("selectionchange", onSelectionChange);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("selectionchange", onSelectionChange);
      document.removeEventListener("keydown", onKey);
    };
  }, [captureSelection]);

  // P-read/3 — route into a tutor mode with the selected passage
  // seeded as the first input. Uses sessionStorage (not query params)
  // because the passage can be long and contain characters that don't
  // survive URL encoding gracefully. Three highlight actions share
  // this code path; only the tutor mode + seed phrasing differ.
  function routeToTutor(mode: "lost" | "explain" | "quiz", seed: string) {
    if (!courseId) {
      setSaveState({
        kind: "error",
        message: "This material isn't tied to a course — can't open the tutor.",
      });
      return;
    }
    try {
      window.sessionStorage.setItem(`tutor-seed:${courseId}`, seed);
    } catch (err) {
      // Storage quota / disabled storage — degrade by routing without
      // the seed. Better to land on the tutor than to silently fail.
      logger.warn("read-along: tutor-seed write failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
    router.push(`/student/courses/${courseId}/mastery-path/tutor/${mode}`);
  }

  function imConfused() {
    if (!selection) return;
    const passage = selection.text.slice(0, 600);
    routeToTutor(
      "lost",
      `I'm confused by this passage from the reading:\n\n"${passage}"\n\nCan you walk me through it?`,
    );
  }

  function explainThis() {
    if (!selection) return;
    const passage = selection.text.slice(0, 600);
    routeToTutor(
      "explain",
      `Explain this passage from the reading in plain language:\n\n"${passage}"\n\nKeep it simple — what's the core idea, and why does it matter?`,
    );
  }

  function quizMe() {
    if (!selection) return;
    const passage = selection.text.slice(0, 600);
    routeToTutor(
      "quiz",
      `Quiz me on this passage from the reading:\n\n"${passage}"\n\nA few quick questions, increasing difficulty.`,
    );
  }

  async function noteThis() {
    if (!selection) return;
    if (!courseId) {
      setSaveState({
        kind: "error",
        message: "This material isn't tied to a course — can't save to notebook.",
      });
      return;
    }
    if (saveState.kind === "pending") return;

    const lineMarkdown =
      selection.text.length > NOTEBOOK_LINE_MAX
        ? `${selection.text.slice(0, NOTEBOOK_LINE_MAX - 1)}…`
        : selection.text;

    setSaveState({ kind: "pending" });
    try {
      const res = await fetch("/api/student/notebook-entry", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId,
          source: {
            kind: "manual",
            // Encodes provenance back to the exact reading + chunk so a
            // future "Why is this here?" surface can resolve the source.
            refId: `read:${materialId}:${selection.chunkIndex}`,
          },
          lineMarkdown,
          authoredBy: "STUDENT",
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { reason?: string };
        throw new Error(body.reason ?? `status ${res.status}`);
      }
      setSaveState({ kind: "success" });
      // Auto-dismiss the menu after a brief success beat so the page
      // returns to its calm state.
      window.setTimeout(() => {
        setSelection(null);
        setSaveState({ kind: "idle" });
      }, 1400);
    } catch (err) {
      logger.error("read-along: note this failed", {
        materialId,
        chunkIndex: selection.chunkIndex,
        error: err instanceof Error ? err.message : String(err),
      });
      setSaveState({
        kind: "error",
        message: "Couldn't save to notebook. Try again in a moment.",
      });
    }
  }

  if (!selection) return null;

  // Menu width is ~ 360px on desktop; clamp X so it doesn't overflow
  // the viewport edges.
  const MENU_HALF_WIDTH = 180;
  const MENU_OFFSET_Y = 8;
  const clampedX = Math.max(
    MENU_HALF_WIDTH + 8,
    Math.min(window.innerWidth - MENU_HALF_WIDTH - 8, selection.anchorX),
  );
  const top = selection.anchorY + window.scrollY + MENU_OFFSET_Y;
  const left = clampedX;
  const isPending = saveState.kind === "pending";
  const isSuccess = saveState.kind === "success";

  return (
    <div
      ref={menuRef}
      className={cn(
        "absolute z-50 -translate-x-1/2",
        "rounded-card border border-border bg-card shadow-[var(--depth-2)]",
        "px-3 py-2",
      )}
      style={{ top, left }}
      role="menu"
      aria-label="Highlight actions"
      data-testid="read-highlight-menu"
      onMouseDown={(e) => {
        // Prevent the menu's own click from collapsing the selection.
        e.preventDefault();
      }}
    >
      {isSuccess ? (
        <p
          className="flex items-center gap-1.5 px-2 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
          role="status"
        >
          <Check className="h-3.5 w-3.5" aria-hidden />
          Saved to notebook
        </p>
      ) : (
        <div className="flex items-center gap-1">
          <ActionButton
            label="Explain"
            icon={<Sparkles className="h-3.5 w-3.5" aria-hidden />}
            onClick={() => explainThis()}
            disabled={isPending || courseId === null}
            stub={courseId === null ? "needs course" : null}
          />
          <ActionButton
            label="Quiz me"
            icon={<MessageSquare className="h-3.5 w-3.5" aria-hidden />}
            onClick={() => quizMe()}
            disabled={isPending || courseId === null}
            stub={courseId === null ? "needs course" : null}
          />
          <ActionButton
            label={isPending ? "Saving…" : "Note this"}
            icon={
              isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              ) : (
                <PenLine className="h-3.5 w-3.5" aria-hidden />
              )
            }
            onClick={() => void noteThis()}
            disabled={isPending || courseId === null}
            primary
            stub={courseId === null ? "needs course" : null}
          />
          <ActionButton
            label="I'm confused"
            icon={<HelpCircle className="h-3.5 w-3.5" aria-hidden />}
            onClick={() => imConfused()}
            disabled={isPending || courseId === null}
            stub={courseId === null ? "needs course" : null}
          />
        </div>
      )}
      {saveState.kind === "error" ? (
        <p
          className="mt-2 max-w-[260px] text-[11px] text-amber-700 dark:text-amber-300"
          role="alert"
          data-testid="read-highlight-menu-error"
        >
          {saveState.message}
        </p>
      ) : null}
    </div>
  );
}

function ActionButton({
  label,
  icon,
  onClick,
  disabled,
  primary,
  stub,
}: {
  label: string;
  icon: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  primary?: boolean;
  stub?: string | null;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={stub ? `Coming in ${stub}` : undefined}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 text-[11px] font-semibold",
        "transition-colors",
        primary
          ? "bg-momentum text-white hover:bg-momentum-deep"
          : "bg-card text-ink hover:bg-canvas",
        "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-card",
        primary && disabled ? "disabled:hover:bg-momentum" : "",
      )}
    >
      {icon}
      {label}
    </button>
  );
}

// ─── Try this yourself (P-read/4) ──────────────────────────────

function TryThisYourselfCta({
  chunkText,
  chunkIndex,
  courseId,
  sectionTitle,
}: {
  chunkText: string;
  chunkIndex: number;
  courseId: string | null;
  sectionTitle: string | null;
}) {
  const router = useRouter();

  function start() {
    if (!courseId) return;
    const passage = chunkText.slice(0, 600);
    const seed =
      `Try-this-yourself from the reading${sectionTitle ? ` (${sectionTitle})` : ""}.\n\n` +
      `Here's the worked example I just read:\n\n"${passage}"\n\n` +
      `Pose me a similar problem with different numbers and walk me through the solution Socratically — don't give me the answer until I try.`;
    try {
      window.sessionStorage.setItem(`tutor-seed:${courseId}`, seed);
    } catch (err) {
      logger.warn("read-along: try-this seed write failed", {
        chunkIndex,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    // Routes to homework-help — the Socratic mode that *guides* without
    // handing over the solution. Better fit than `quiz` (multiple-choice
    // pace) for a single deep "try this" interaction.
    router.push(`/student/courses/${courseId}/mastery-path/tutor/homework`);
  }

  if (!courseId) {
    return (
      <p className="mt-3 text-[11px] italic text-ink-subtle">
        Try-this-yourself needs a course tie — this material is in the
        general library.
      </p>
    );
  }

  return (
    <div className="mt-4 flex items-center justify-between gap-3 rounded-card border border-momentum/30 bg-momentum/5 px-3 py-2.5">
      <p className="text-xs leading-snug text-ink">
        <span className="font-semibold text-momentum">Worked example.</span>{" "}
        Want to try a similar one yourself?
      </p>
      <button
        type="button"
        onClick={() => start()}
        className={cn(
          "shrink-0 inline-flex items-center gap-1.5 rounded-pill",
          "bg-momentum px-3 py-1 text-[11px] font-bold text-white",
          "shadow-[var(--depth-1)] transition-colors hover:bg-momentum-deep",
        )}
        data-testid="read-try-this-yourself"
      >
        Try this yourself →
      </button>
    </div>
  );
}

// ─── Dwell tracker (P-read/5) ──────────────────────────────────

const DWELL_MIN_MS = 2000;
const DWELL_BUFFER_MAX = 100;

type PendingEvent = {
  materialId: string;
  chunkId: string;
  eventType: "DWELLED";
  dwellMs: number;
};

/**
 * Per-chunk dwell tracker. Wires an IntersectionObserver to every
 * `[data-chunk-id]` node, records "visible since" timestamps when
 * each enters the viewport, and emits a DWELLED event when it leaves
 * (provided ≥ DWELL_MIN_MS — drives out drive-by scrolls).
 *
 * Flushes on:
 *   - `pagehide` (mobile-safe replacement for unload)
 *   - `visibilitychange` to hidden (covers tab switches)
 * via `navigator.sendBeacon` so the request doesn't get killed by
 * the navigation. Falls back to `fetch(keepalive: true)` when the
 * beacon API isn't available.
 */
function DwellTracker({ materialId }: { materialId: string }) {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (typeof IntersectionObserver === "undefined") return;

    const visibleSince = new Map<string, number>();
    const pending: PendingEvent[] = [];

    function flush() {
      if (pending.length === 0) return;
      // Capture chunks that are still visible at flush time so we
      // don't lose their dwell on unload.
      const flushAt = Date.now();
      for (const [chunkId, since] of visibleSince.entries()) {
        const dwellMs = flushAt - since;
        if (dwellMs >= DWELL_MIN_MS) {
          pending.push({
            materialId,
            chunkId,
            eventType: "DWELLED",
            dwellMs,
          });
        }
      }
      visibleSince.clear();

      const payload = JSON.stringify({ events: pending.splice(0) });
      const url = "/api/student/material-engagement";
      try {
        if (navigator.sendBeacon) {
          const blob = new Blob([payload], { type: "application/json" });
          navigator.sendBeacon(url, blob);
        } else {
          // Best-effort fetch with keepalive so the request survives
          // page navigation even without sendBeacon.
          void fetch(url, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: payload,
            keepalive: true,
          }).catch(() => {});
        }
      } catch (err) {
        logger.warn("read-along: dwell flush failed", {
          materialId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const now = Date.now();
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          const chunkId = el.getAttribute("data-chunk-id");
          if (!chunkId) continue;

          if (entry.isIntersecting) {
            // Re-entries reset the visibility timer — we record dwell
            // per "view session" not cumulative.
            visibleSince.set(chunkId, now);
          } else {
            const since = visibleSince.get(chunkId);
            if (since === undefined) continue;
            visibleSince.delete(chunkId);
            const dwellMs = now - since;
            if (dwellMs < DWELL_MIN_MS) continue;
            if (pending.length >= DWELL_BUFFER_MAX) {
              // Defensive cap. Drop oldest to make room (a flood of
              // events is more useful as recent samples).
              pending.shift();
            }
            pending.push({
              materialId,
              chunkId,
              eventType: "DWELLED",
              dwellMs,
            });
          }
        }
      },
      // Rendered chunk needs to be substantially in view to count —
      // 50% threshold is the sweet spot between "scrolling past" and
      // "actually reading".
      { threshold: 0.5 },
    );

    // Attach observer to every chunk currently in the DOM. The reader
    // renders all chunks at once (no virtualization), so this is a
    // single pass — no MutationObserver needed.
    const nodes = document.querySelectorAll<HTMLElement>("[data-chunk-id]");
    for (const node of Array.from(nodes)) observer.observe(node);

    function onVisibilityChange() {
      if (document.visibilityState === "hidden") flush();
    }
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      observer.disconnect();
      // Final flush on component unmount (e.g. client-side route away).
      flush();
    };
  }, [materialId]);

  return null;
}

function LoadError({
  reason,
}: {
  reason: "not_found" | "not_enrolled";
}) {
  const headline =
    reason === "not_enrolled"
      ? "You don't have access to this material."
      : "We can't find this material.";
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-start px-5 py-10 sm:px-6">
      <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
        Reading
      </p>
      <h1 className="mb-3 text-[var(--type-h2)] font-semibold leading-tight text-ink">
        {headline}
      </h1>
      <p className="text-sm leading-relaxed text-ink-muted">
        Head back to{" "}
        <Link
          href="/student/dashboard"
          className="font-semibold text-ink underline"
        >
          your dashboard
        </Link>
        .
      </p>
    </main>
  );
}
