"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  Check,
  CheckCircle2,
  HelpCircle,
  Loader2,
  XCircle,
} from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * /student/lecture/[lectureId]/consolidation — Phase 18 P18/2 + P18/3.
 *
 * The 5-minute post-lecture wrap. Pulls Coach-written recap +
 * moment list from /api/student/lecture-consolidation/[id], runs an
 * inline MCQ from /lecture-quick-check (P18/3), lets the student
 * commit one line to their Notebook, and routes them back to /today.
 */

type MomentType = "CONFUSED" | "CLICKED" | "BOOKMARKED";

type Moment = {
  id: string;
  type: MomentType;
  timestampMs: number;
  createdAt: string;
};

type Lesson = {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  scheduledAt: string | null;
};

type ConsolidationResponse =
  | { ok: false }
  | {
      ok: true;
      lesson: Lesson;
      counts: {
        confused: number;
        clicked: number;
        bookmarked: number;
        total: number;
      };
      moments: Moment[];
      recap: string;
      notebookLine: string;
    };

type SaveState = "idle" | "saving" | "saved" | "error";

export default function ConsolidationPage({
  params,
}: {
  params: Promise<{ lectureId: string }>;
}) {
  const { lectureId } = use(params);
  const [data, setData] = useState<ConsolidationResponse | null>(null);
  const [save, setSave] = useState<SaveState>("idle");
  const [editedLine, setEditedLine] = useState<string>("");

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/student/lecture-consolidation/${lectureId}`,
        );
        if (unmounted) return;
        if (!res.ok) {
          setData({ ok: false });
          return;
        }
        const json = (await res.json()) as ConsolidationResponse;
        if (unmounted) return;
        setData(json);
        if (json.ok) setEditedLine(json.notebookLine);
      } catch {
        if (!unmounted) setData({ ok: false });
      }
    })();
    return () => {
      unmounted = true;
    };
  }, [lectureId]);

  if (!data) {
    return (
      <main className="flex min-h-screen items-center justify-center px-5 py-10">
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading the wrap…
        </div>
      </main>
    );
  }

  if (!data.ok) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-start px-5 py-10 sm:px-6">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          After class
        </p>
        <h1 className="mb-3 text-[var(--type-h2)] font-semibold leading-tight text-ink">
          Nothing to wrap up here.
        </h1>
        <p className="text-sm leading-relaxed text-ink-muted">
          Either the lecture isn't on your syllabus or you aren't
          enrolled in the course. Head back to{" "}
          <Link
            href="/student/today"
            className="font-semibold text-ink underline"
          >
            Today
          </Link>
          .
        </p>
      </main>
    );
  }

  const { lesson, counts, moments, recap } = data;

  async function saveToNotebook() {
    if (save !== "idle" && save !== "error") return;
    setSave("saving");
    try {
      const res = await fetch("/api/student/notebook-entry", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId: lesson.courseId,
          source: { kind: "lecture", refId: lesson.id },
          lineMarkdown: editedLine.trim(),
          authoredBy: "ATLAS",
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSave("saved");
    } catch {
      setSave("error");
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col px-5 py-8 sm:px-6 sm:py-10">
      <header className="mb-6">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          After class
        </p>
        <h1 className="text-[var(--type-h2)] font-semibold leading-tight tracking-tight text-ink">
          {recap}
        </h1>
        <p className="mt-2 text-xs text-ink-muted">
          {lesson.title} · {lesson.courseTitle}
        </p>
      </header>

      <section className="mb-6 grid grid-cols-3 gap-3 text-center">
        <CountTile
          label="Confused"
          icon={<HelpCircle className="h-4 w-4" aria-hidden />}
          value={counts.confused}
          tone="amber"
        />
        <CountTile
          label="Clicked"
          icon={<CheckCircle2 className="h-4 w-4" aria-hidden />}
          value={counts.clicked}
          tone="emerald"
        />
        <CountTile
          label="Bookmarks"
          icon={<Bookmark className="h-4 w-4" aria-hidden />}
          value={counts.bookmarked}
          tone="violet"
        />
      </section>

      <QuickCheckCard lectureId={lesson.id} />

      <section className="mb-6 rounded-card border border-border bg-card px-5 py-5 sm:px-6 sm:py-6">
        <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          Save to your notebook
        </p>
        <textarea
          value={editedLine}
          onChange={(e) => {
            setEditedLine(e.target.value);
            if (save === "saved" || save === "error") setSave("idle");
          }}
          disabled={save === "saving" || save === "saved"}
          rows={3}
          maxLength={800}
          className={cn(
            "w-full resize-none rounded-md border border-border bg-transparent",
            "px-3 py-2 text-sm leading-relaxed text-ink",
            "focus:border-ink/40 focus:outline-none",
            "disabled:opacity-60",
          )}
          data-testid="notebook-line"
        />
        <div className="mt-3 flex items-center justify-between gap-3">
          <span className="text-[11px] text-ink-subtle">
            Pillar 3 — your evergreen notes per course.
          </span>
          {save === "saved" ? (
            <span
              className="inline-flex items-center gap-1 text-xs font-semibold text-momentum"
              data-testid="notebook-saved"
            >
              <Check className="h-3.5 w-3.5" /> Saved
            </span>
          ) : (
            <button
              type="button"
              onClick={saveToNotebook}
              disabled={
                save === "saving" || editedLine.trim().length < 2
              }
              className={cn(
                "inline-flex items-center gap-1.5 rounded-pill",
                "bg-momentum px-4 py-2 text-xs font-bold text-white",
                "shadow-[var(--depth-1)]",
                "transition-all duration-150 ease-snap hover:bg-momentum-deep",
                "disabled:cursor-not-allowed disabled:opacity-60",
              )}
              data-testid="notebook-save-btn"
            >
              {save === "saving" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : null}
              {save === "error" ? "Try again" : "Save line"}
            </button>
          )}
        </div>
      </section>

      {moments.length > 0 ? (
        <section className="mb-8 rounded-card border border-border bg-card px-5 py-5 sm:px-6 sm:py-6">
          <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
            Moments you saved
          </p>
          <ul className="space-y-2">
            {moments.map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <span className="flex items-center gap-2">
                  {iconForType(m.type)}
                  <span className="text-ink">
                    {labelForType(m.type)}
                  </span>
                </span>
                <span className="text-[11px] tabular-nums text-ink-subtle">
                  {formatStamp(m.timestampMs)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Link
        href="/student/today"
        className={cn(
          "self-start text-xs font-semibold text-momentum hover:text-momentum-deep",
        )}
      >
        Back to Today ›
      </Link>
    </main>
  );
}

type QuickCheckResponse =
  | { ok: false }
  | {
      ok: true;
      question: {
        stem: string;
        options: string[];
        correctIndex: number;
        rationale: string;
      };
    };

function QuickCheckCard({ lectureId }: { lectureId: string }) {
  const [data, setData] = useState<QuickCheckResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/student/lecture-quick-check/${lectureId}`,
          { method: "POST" },
        );
        if (unmounted) return;
        if (!res.ok) {
          setData({ ok: false });
          return;
        }
        const json = (await res.json()) as QuickCheckResponse;
        if (unmounted) return;
        setData(json);
      } catch {
        if (!unmounted) setData({ ok: false });
      } finally {
        if (!unmounted) setLoading(false);
      }
    })();
    return () => {
      unmounted = true;
    };
  }, [lectureId]);

  if (loading) {
    return (
      <section
        className="mb-6 rounded-card border border-border bg-card px-5 py-5 sm:px-6 sm:py-6"
        data-testid="quick-check-loading"
      >
        <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          Quick check
        </p>
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Drafting one question…
        </div>
      </section>
    );
  }

  if (!data || !data.ok) {
    // Silently omit the section when the agent didn't produce a question.
    return null;
  }

  const { question } = data;
  const correct = submitted && picked === question.correctIndex;
  const wrong = submitted && picked !== null && picked !== question.correctIndex;

  return (
    <section
      className="mb-6 rounded-card border border-border bg-card px-5 py-5 sm:px-6 sm:py-6"
      data-testid="quick-check"
    >
      <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
        Quick check
      </p>
      <p className="mb-4 text-sm font-semibold leading-relaxed text-ink">
        {question.stem}
      </p>
      <ul className="space-y-2" data-testid="quick-check-options">
        {question.options.map((opt, i) => {
          const isPicked = picked === i;
          const isCorrect = submitted && i === question.correctIndex;
          const isWrongPick = submitted && isPicked && !isCorrect;
          return (
            <li key={i}>
              <button
                type="button"
                onClick={() => {
                  if (submitted) return;
                  setPicked(i);
                }}
                disabled={submitted}
                className={cn(
                  "flex w-full items-start gap-3 rounded-md border px-3 py-2",
                  "text-left text-sm transition-colors",
                  !submitted && isPicked
                    ? "border-momentum/60 bg-momentum/5"
                    : "border-border hover:bg-ink/5",
                  isCorrect && "border-emerald-500/60 bg-emerald-500/10",
                  isWrongPick && "border-rose-500/60 bg-rose-500/10",
                  "disabled:cursor-default",
                )}
                data-testid={`quick-check-option-${i}`}
              >
                <span
                  className={cn(
                    "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center",
                    "rounded-full border text-[11px] font-bold tabular-nums",
                    !submitted && isPicked
                      ? "border-momentum bg-momentum text-white"
                      : "border-border text-ink-muted",
                    isCorrect && "border-emerald-500 bg-emerald-500 text-white",
                    isWrongPick && "border-rose-500 bg-rose-500 text-white",
                  )}
                >
                  {String.fromCharCode(65 + i)}
                </span>
                <span className="flex-1 text-ink">{opt}</span>
                {isCorrect ? (
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500"
                    aria-hidden
                  />
                ) : null}
                {isWrongPick ? (
                  <XCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-rose-500"
                    aria-hidden
                  />
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex items-center justify-between gap-3">
        {submitted ? (
          <p
            className={cn(
              "text-xs leading-relaxed",
              correct ? "text-emerald-500" : "text-ink-muted",
            )}
            data-testid="quick-check-rationale"
          >
            {correct ? "Locked in. " : ""}
            {question.rationale}
          </p>
        ) : (
          <span className="text-[11px] text-ink-subtle">
            Pick one — feedback shows after you commit.
          </span>
        )}
        {!submitted ? (
          <button
            type="button"
            onClick={() => setSubmitted(true)}
            disabled={picked === null}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-pill",
              "bg-momentum px-4 py-2 text-xs font-bold text-white",
              "shadow-[var(--depth-1)]",
              "transition-all duration-150 ease-snap hover:bg-momentum-deep",
              "disabled:cursor-not-allowed disabled:opacity-60",
            )}
            data-testid="quick-check-submit"
          >
            Commit
          </button>
        ) : null}
      </div>
      {wrong ? (
        <div className="mt-3 text-[11px] text-ink-subtle">
          Tap-through pattern suggests this one is worth a Notebook line.
        </div>
      ) : null}
    </section>
  );
}

function CountTile({
  label,
  icon,
  value,
  tone,
}: {
  label: string;
  icon: React.ReactNode;
  value: number;
  tone: "amber" | "emerald" | "violet";
}) {
  const toneClass =
    tone === "amber"
      ? "border-amber-500/40 bg-amber-500/5"
      : tone === "emerald"
        ? "border-emerald-500/40 bg-emerald-500/5"
        : "border-violet-500/40 bg-violet-500/5";
  return (
    <div
      className={cn(
        "rounded-card border px-3 py-3",
        toneClass,
      )}
    >
      <div className="mb-1 flex items-center justify-center gap-1 text-ink">
        {icon}
        <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
          {label}
        </span>
      </div>
      <p className="text-2xl font-semibold tabular-nums text-ink">
        {value}
      </p>
    </div>
  );
}

function iconForType(t: MomentType) {
  if (t === "CONFUSED") return <HelpCircle className="h-3.5 w-3.5 text-amber-500" aria-hidden />;
  if (t === "CLICKED") return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden />;
  return <Bookmark className="h-3.5 w-3.5 text-violet-500" aria-hidden />;
}

function labelForType(t: MomentType): string {
  if (t === "CONFUSED") return "Confused";
  if (t === "CLICKED") return "Clicked";
  return "Bookmarked";
}

function formatStamp(ms: number): string {
  const mins = Math.floor(ms / 60_000);
  const secs = Math.floor((ms % 60_000) / 1000);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}
