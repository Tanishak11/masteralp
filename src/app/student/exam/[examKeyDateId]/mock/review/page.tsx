"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Loader2, X } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * /student/exam/[examKeyDateId]/mock/review — Phase 20 (Pillar 6) P20/3c.
 *
 * Post-mortem walkthrough for a completed mock paper. Read-only —
 * shows every question with the student's pick marked + the correct
 * option highlighted + the explanation. The point is the *learning*
 * loop: every miss should turn into a moment of "oh, that's why."
 *
 * Open-response questions (SHORT_ANSWER / CONCEPT_CHECK) render with
 * the student's typed answer + a "not auto-graded" tag for honesty —
 * the rubric grader for those lands in a follow-on slice.
 */

type ReviewQuestion = {
  type?: string;
  prompt?: string;
  options?: string[];
  correctIndex?: number;
  correctAnswer?: string;
  explanation?: string;
  topic?: string;
  studentAnswer?: string | number | null;
  studentSelectedIndex?: number | null;
  isCorrect?: boolean | null;
};

type ReviewPaper = {
  id: string;
  questions: ReviewQuestion[];
  scoreOverall: number | null;
  completedAt: string;
  mcqCorrect: number;
  mcqTotal: number;
  ungradedCount: number;
  examTitle: string;
  courseTitle: string;
};

type ReviewResponse =
  | { ok: true; paper: ReviewPaper }
  | {
      ok: false;
      reason:
        | "not_found"
        | "not_enrolled"
        | "no_paper"
        | "not_completed";
    };

export default function MockExamReviewPage({
  params,
}: {
  params: Promise<{ examKeyDateId: string }>;
}) {
  const { examKeyDateId } = use(params);
  const [data, setData] = useState<ReviewResponse | null>(null);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/student/exam-runways/${examKeyDateId}/mock/review`,
        );
        if (unmounted) return;
        const json = (await res.json()) as ReviewResponse;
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

  if (!data) {
    return (
      <main className="flex min-h-screen items-center justify-center px-5 py-10">
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading the review…
        </div>
      </main>
    );
  }

  if (!data.ok) {
    return <LoadError reason={data.reason} examKeyDateId={examKeyDateId} />;
  }

  const { paper } = data;
  const scorePct =
    typeof paper.scoreOverall === "number"
      ? Math.round(paper.scoreOverall * 100)
      : null;

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 sm:py-10">
      <Link
        href={`/student/exam/${examKeyDateId}`}
        className="mb-6 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
        Runway
      </Link>

      <header className="mb-8">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-momentum">
          Mock review · {paper.examTitle}
        </p>
        <h1 className="text-[var(--type-h1)] font-semibold leading-tight tracking-tight text-ink">
          {scorePct !== null
            ? `${paper.mcqCorrect} of ${paper.mcqTotal} correct`
            : "Review"}
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          {paper.courseTitle} · finished {formatDate(paper.completedAt)}
          {scorePct !== null ? ` · ${scorePct}% MCQ score` : ""}
        </p>
        {paper.ungradedCount > 0 ? (
          <p className="mt-2 text-[11px] text-ink-subtle">
            {paper.ungradedCount} open-response question
            {paper.ungradedCount === 1 ? "" : "s"} not auto-graded — rubric
            grader ships in a follow-on slice.
          </p>
        ) : null}
      </header>

      <ol className="space-y-6">
        {paper.questions.map((q, i) => (
          <ReviewCard key={i} index={i} question={q} />
        ))}
      </ol>

      <div className="mt-10">
        <Link
          href={`/student/exam/${examKeyDateId}`}
          className="text-xs font-semibold text-momentum hover:text-momentum-deep"
        >
          Back to runway ›
        </Link>
      </div>
    </main>
  );
}

// ─── Subcomponents ──────────────────────────────────────────────

function ReviewCard({
  index,
  question,
}: {
  index: number;
  question: ReviewQuestion;
}) {
  const isMcq =
    question.type === "MULTIPLE_CHOICE" || question.type === "TRUE_FALSE";
  const correct = question.isCorrect === true;
  const skipped = question.studentSelectedIndex === null && isMcq;

  return (
    <li
      className="rounded-card border border-border bg-card px-5 py-5 sm:px-6 sm:py-6"
      data-testid="mock-review-card"
    >
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          Q{index + 1}
          {question.topic ? ` · ${question.topic}` : ""}
        </p>
        <Verdict isCorrect={correct} skipped={skipped} isMcq={isMcq} />
      </div>

      <h2 className="mb-4 text-base font-semibold leading-snug text-ink">
        {question.prompt ?? ""}
      </h2>

      {isMcq && (question.options?.length ?? 0) > 0 ? (
        <ul className="space-y-2">
          {(question.options ?? []).map((opt, i) => {
            const isCorrectOpt = i === question.correctIndex;
            const isStudentPick = i === question.studentSelectedIndex;
            const tone = isCorrectOpt
              ? "border-emerald-500/50 bg-emerald-500/5"
              : isStudentPick
                ? "border-amber-500/50 bg-amber-500/5"
                : "border-border bg-card";
            return (
              <li
                key={i}
                className={cn(
                  "flex items-start gap-3 rounded-card border px-3 py-2.5 text-sm",
                  tone,
                )}
                data-testid={`mock-review-option-${i}`}
              >
                <span
                  className={cn(
                    "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold",
                    isCorrectOpt
                      ? "border-emerald-600 bg-emerald-500 text-white"
                      : isStudentPick
                        ? "border-amber-600 bg-amber-500 text-white"
                        : "border-ink-subtle/40 text-ink-subtle",
                  )}
                  aria-hidden
                >
                  {String.fromCharCode(65 + i)}
                </span>
                <span className="flex-1 text-ink">{opt}</span>
                {isCorrectOpt ? (
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                    aria-label="Correct answer"
                  />
                ) : null}
                {isStudentPick && !isCorrectOpt ? (
                  <X
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                    aria-label="Your pick"
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="rounded-card border border-border bg-canvas px-3 py-2.5 text-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
            Your answer
          </p>
          <p className="mt-1 text-sm text-ink">
            {question.studentAnswer ?? <em className="text-ink-subtle">No answer recorded.</em>}
          </p>
          {question.correctAnswer ? (
            <>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Reference answer
              </p>
              <p className="mt-1 text-sm text-ink">{question.correctAnswer}</p>
            </>
          ) : null}
        </div>
      )}

      {question.explanation ? (
        <div className="mt-4 rounded-card border border-momentum/20 bg-momentum/5 px-3 py-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-momentum">
            Why
          </p>
          <p className="mt-1 text-sm leading-relaxed text-ink">
            {question.explanation}
          </p>
        </div>
      ) : null}
    </li>
  );
}

function Verdict({
  isCorrect,
  skipped,
  isMcq,
}: {
  isCorrect: boolean;
  skipped: boolean;
  isMcq: boolean;
}) {
  if (!isMcq) {
    return (
      <span className="text-[11px] font-semibold text-ink-subtle">
        Open response
      </span>
    );
  }
  if (skipped) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-subtle">
        Skipped
      </span>
    );
  }
  if (isCorrect) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
        <Check className="h-3 w-3" aria-hidden />
        Correct
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
      <X className="h-3 w-3" aria-hidden />
      Missed
    </span>
  );
}

function LoadError({
  reason,
  examKeyDateId,
}: {
  reason: "not_found" | "not_enrolled" | "no_paper" | "not_completed";
  examKeyDateId: string;
}) {
  const headline =
    reason === "not_completed"
      ? "You haven't finished this mock yet."
      : reason === "no_paper"
        ? "There's no mock paper to review."
        : reason === "not_enrolled"
          ? "You aren't enrolled in this course."
          : "We can't find this exam.";
  const sub =
    reason === "not_completed"
      ? "Submit the exam first, then come back for the walkthrough."
      : "Head back to the runway page.";
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-start px-5 py-10 sm:px-6">
      <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
        Mock review
      </p>
      <h1 className="mb-3 text-[var(--type-h2)] font-semibold leading-tight text-ink">
        {headline}
      </h1>
      <p className="mb-4 text-sm leading-relaxed text-ink-muted">{sub}</p>
      <Link
        href={`/student/exam/${examKeyDateId}`}
        className="text-xs font-semibold text-momentum hover:text-momentum-deep"
      >
        Back to runway ›
      </Link>
    </main>
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
