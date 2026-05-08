"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { useAtlasMindSilence } from "@/components/atlas-mind/AtlasMindSilenceContext";
import { logger } from "@/lib/logger";
import { cn } from "@/lib/utils";

/**
 * /student/exam/[examKeyDateId]/mock — Phase 20 (Pillar 6) P20/3b.
 *
 * Faithful exam-mode surface for taking a generated MockExamPaper.
 *
 * Plan §4.6 constraints:
 *   - Timer counts down from `timeLimitMinutes`, anchored to the
 *     server-stamped `servedAt`. Refresh-safe: the remaining time is
 *     re-derived from servedAt on every mount, not from a local clock.
 *   - No hints. The wire payload from `GET .../mock` strips
 *     correctIndex / correctAnswer / explanation — the client never
 *     learns the answer key during the test.
 *   - No Atlas mid-test: this MVP doesn't surface the Tutor button.
 *     (The global Atlas Mind indicator in the corner stays — its
 *     read-only "listening" state isn't an interactive tutor channel.
 *     Hiding it requires a layout-level signal; ships with P20/3c.)
 *   - One question at a time. Prev / Next; Submit on the last
 *     question or when the timer hits 0 (auto-submit).
 *
 * Grading: only MCQ + TRUE_FALSE are scored at submit (server-side).
 * SHORT_ANSWER / CONCEPT_CHECK answers are persisted but not graded
 * here — open-response rubric grading + post-mortem ship with P20/3c.
 */

type MockWireQuestion = {
  type: string;
  prompt: string;
  options: string[];
  topic: string;
  difficulty: string;
};

type MockPaper = {
  id: string;
  questions: MockWireQuestion[];
  timeLimitMinutes: number;
  servedAt: string | null;
  examTitle: string;
  courseTitle: string;
};

type LoadResponse =
  | { ok: true; paper: MockPaper }
  | {
      ok: false;
      reason:
        | "not_found"
        | "not_enrolled"
        | "no_paper"
        | "already_completed";
    };

type SubmitResponse =
  | {
      ok: true;
      scoreOverall: number | null;
      completedAt: string;
      mcqCorrect: number;
      mcqTotal: number;
    }
  | { ok: false; reason: string };

export default function MockExamPage({
  params,
}: {
  params: Promise<{ examKeyDateId: string }>;
}) {
  const { examKeyDateId } = use(params);
  const router = useRouter();

  // No Atlas mid-test — silence the floating Mind panel for the
  // lifetime of this surface. The /review post-exam route doesn't
  // mount this hook, so Atlas comes back there.
  useAtlasMindSilence();

  const [data, setData] = useState<LoadResponse | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // The auto-submit guard prevents the timer + manual submit from
  // double-firing. Once we start submitting, no other path may.
  const submittingRef = useRef(false);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/student/exam-runways/${examKeyDateId}/mock`,
        );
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
  }, [examKeyDateId]);

  // 1-second tick for the timer.
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const submit = useCallback(async () => {
    if (submittingRef.current) return;
    if (!data || !data.ok) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    const payload = {
      answers: Object.entries(answers).map(([k, v]) => ({
        index: Number(k),
        choice: v,
      })),
    };
    try {
      const res = await fetch(
        `/api/student/exam-runways/${examKeyDateId}/mock`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const json = (await res.json()) as SubmitResponse;
      if (!res.ok || !json.ok) {
        throw new Error(json.ok ? "unknown" : json.reason);
      }
      router.push(`/student/exam/${examKeyDateId}`);
    } catch (err) {
      logger.error("mock-exam: submit failed", {
        examKeyDateId,
        error: err instanceof Error ? err.message : String(err),
      });
      setSubmitError("Couldn't submit your exam. Try again in a moment.");
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [answers, data, examKeyDateId, router]);

  // Compute remaining seconds from servedAt + timeLimitMinutes.
  const remainingSeconds = useMemo(() => {
    if (!data || !data.ok) return null;
    const { servedAt, timeLimitMinutes } = data.paper;
    if (!servedAt) return timeLimitMinutes * 60;
    const startedAt = new Date(servedAt).getTime();
    if (!Number.isFinite(startedAt)) return timeLimitMinutes * 60;
    const elapsedSec = Math.floor((now - startedAt) / 1000);
    return Math.max(0, timeLimitMinutes * 60 - elapsedSec);
  }, [data, now]);

  // Auto-submit at zero.
  useEffect(() => {
    if (remainingSeconds === 0 && !submittingRef.current && data?.ok) {
      void submit();
    }
  }, [remainingSeconds, data, submit]);

  if (!data) {
    return (
      <main className="flex min-h-screen items-center justify-center px-5 py-10">
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Setting the timer…
        </div>
      </main>
    );
  }

  if (!data.ok) {
    return <LoadError reason={data.reason} examKeyDateId={examKeyDateId} />;
  }

  const { paper } = data;
  const questions = paper.questions;

  if (questions.length === 0) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-start px-5 py-10 sm:px-6">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          Mock exam
        </p>
        <h1 className="mb-3 text-[var(--type-h2)] font-semibold leading-tight text-ink">
          This paper has no questions.
        </h1>
      </main>
    );
  }

  const current = questions[currentIndex];
  const totalAnswered = Object.keys(answers).length;
  const isLast = currentIndex === questions.length - 1;
  const lowTime = remainingSeconds !== null && remainingSeconds <= 5 * 60;

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 sm:py-10">
      <header className="mb-6 flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-momentum">
            Mock exam · {paper.examTitle}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-subtle">
            {paper.courseTitle} · {questions.length} questions ·{" "}
            {paper.timeLimitMinutes} min
          </p>
        </div>
        <Timer remainingSeconds={remainingSeconds} lowTime={lowTime} />
      </header>

      <ProgressBar
        current={currentIndex + 1}
        total={questions.length}
        answered={totalAnswered}
      />

      <section
        className="mt-6 rounded-card border border-border bg-card px-5 py-6 sm:px-7 sm:py-8"
        data-testid="mock-exam-question-card"
      >
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          Question {currentIndex + 1} of {questions.length}
          {current.topic ? ` · ${current.topic}` : ""}
        </p>
        <h2 className="mb-5 text-[var(--type-h2)] font-semibold leading-snug text-ink">
          {current.prompt}
        </h2>

        <ul className="space-y-2">
          {current.options.map((opt, i) => {
            const selected = answers[currentIndex] === i;
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() =>
                    setAnswers((a) => ({ ...a, [currentIndex]: i }))
                  }
                  className={cn(
                    "flex w-full items-start gap-3 rounded-card border px-4 py-3 text-left text-sm",
                    "transition-colors duration-150",
                    selected
                      ? "border-momentum bg-momentum/10 text-ink"
                      : "border-border bg-card text-ink hover:bg-canvas",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-momentum",
                  )}
                  data-testid={`mock-exam-option-${i}`}
                >
                  <span
                    className={cn(
                      "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold",
                      selected
                        ? "border-momentum bg-momentum text-white"
                        : "border-ink-subtle/40 text-ink-subtle",
                    )}
                    aria-hidden
                  >
                    {String.fromCharCode(65 + i)}
                  </span>
                  <span className="flex-1">{opt}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {submitError ? (
        <p
          className="mt-4 rounded-card border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300"
          role="alert"
          data-testid="mock-exam-submit-error"
        >
          {submitError}
        </p>
      ) : null}

      <nav className="mt-6 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
          disabled={currentIndex === 0 || submitting}
          className={cn(
            "rounded-pill border border-border px-4 py-2 text-xs font-semibold text-ink",
            "transition-colors hover:bg-canvas",
            "disabled:cursor-not-allowed disabled:opacity-40",
          )}
        >
          ← Previous
        </button>

        <p className="text-[11px] text-ink-subtle">
          {totalAnswered} / {questions.length} answered
        </p>

        {isLast ? (
          <button
            type="button"
            onClick={() => void submit()}
            disabled={submitting}
            aria-busy={submitting}
            className={cn(
              "inline-flex items-center gap-2 rounded-pill bg-momentum px-5 py-2 text-xs font-bold text-white",
              "shadow-[var(--depth-1)] transition-colors hover:bg-momentum-deep",
              "disabled:cursor-not-allowed disabled:opacity-60",
            )}
            data-testid="mock-exam-submit"
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                Submitting…
              </>
            ) : (
              <>Submit exam</>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() =>
              setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))
            }
            disabled={submitting}
            className={cn(
              "rounded-pill bg-ink px-4 py-2 text-xs font-semibold text-white",
              "transition-colors hover:bg-ink-deep",
              "disabled:cursor-not-allowed disabled:opacity-40",
            )}
          >
            Next →
          </button>
        )}
      </nav>
    </main>
  );
}

// ─── Subcomponents ──────────────────────────────────────────────

function Timer({
  remainingSeconds,
  lowTime,
}: {
  remainingSeconds: number | null;
  lowTime: boolean;
}) {
  if (remainingSeconds === null) {
    return <span className="text-xs text-ink-muted">--:--</span>;
  }
  const mm = Math.floor(remainingSeconds / 60);
  const ss = remainingSeconds % 60;
  return (
    <span
      className={cn(
        "rounded-pill border px-3 py-1.5 font-mono text-xs font-bold tabular-nums",
        lowTime
          ? "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300"
          : "border-border bg-card text-ink",
      )}
      aria-label={`Time remaining: ${mm} minutes ${ss} seconds`}
      data-testid="mock-exam-timer"
    >
      {String(mm).padStart(2, "0")}:{String(ss).padStart(2, "0")}
    </span>
  );
}

function ProgressBar({
  current,
  total,
  answered,
}: {
  current: number;
  total: number;
  answered: number;
}) {
  const pct = (current / total) * 100;
  const ansPct = (answered / total) * 100;
  return (
    <div className="relative h-1 w-full rounded-full bg-canvas">
      <div
        className="absolute inset-y-0 left-0 rounded-full bg-momentum/30"
        style={{ width: `${ansPct}%` }}
        aria-hidden
      />
      <div
        className="absolute inset-y-0 left-0 rounded-full bg-momentum"
        style={{ width: `${pct}%` }}
        aria-hidden
      />
    </div>
  );
}

function LoadError({
  reason,
  examKeyDateId,
}: {
  reason: "not_found" | "not_enrolled" | "no_paper" | "already_completed";
  examKeyDateId: string;
}) {
  const headline =
    reason === "already_completed"
      ? "You've already submitted this mock."
      : reason === "no_paper"
        ? "There's no mock paper to take yet."
        : reason === "not_enrolled"
          ? "You aren't enrolled in this course."
          : "We can't find this exam.";
  const sub =
    reason === "no_paper"
      ? "Generate one from the runway page first."
      : reason === "already_completed"
        ? "Head back to the runway to see your score."
        : "Head back to the runway page.";
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-start px-5 py-10 sm:px-6">
      <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
        Mock exam
      </p>
      <h1 className="mb-3 text-[var(--type-h2)] font-semibold leading-tight text-ink">
        {headline}
      </h1>
      <p className="mb-4 text-sm leading-relaxed text-ink-muted">{sub}</p>
      <a
        href={`/student/exam/${examKeyDateId}`}
        className="text-xs font-semibold text-momentum hover:text-momentum-deep"
      >
        Back to runway ›
      </a>
    </main>
  );
}
