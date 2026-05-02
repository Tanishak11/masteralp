"use client";

import { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Loader2,
  Radio,
  Sparkles,
  XCircle,
} from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * /student/lecture/[lectureId]/prep — Phase 18 Act 1.
 *
 * The pre-lecture 4-minute prep flow (plan §4.2 Act 1). Drops the
 * student into a Coach-voiced primer + 3 prereq priming MCQs walked
 * one at a time. On finish, the page nudges them toward Today (the
 * during-lecture companion is a tap away from the same banner once
 * the lecture starts).
 */

type MCQ = {
  stem: string;
  options: string[];
  correctIndex: number;
  rationale: string;
};

type Lesson = {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  scheduledAt: string | null;
};

type PrepResponse =
  | { ok: false }
  | {
      ok: true;
      lesson: Lesson;
      prep: { primer: string; questions: MCQ[] };
    };

type Step = "primer" | "question" | "done";

export default function LecturePrepPage({
  params,
}: {
  params: Promise<{ lectureId: string }>;
}) {
  const { lectureId } = use(params);
  const [data, setData] = useState<PrepResponse | null>(null);
  const [step, setStep] = useState<Step>("primer");
  const [questionIndex, setQuestionIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/student/lecture-prep/${lectureId}`,
          { method: "POST" },
        );
        if (unmounted) return;
        if (!res.ok) {
          setData({ ok: false });
          return;
        }
        const json = (await res.json()) as PrepResponse;
        if (unmounted) return;
        setData(json);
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
          Setting up your 4-minute prep…
        </div>
      </main>
    );
  }

  if (!data.ok) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-start px-5 py-10 sm:px-6">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          Pre-lecture
        </p>
        <h1 className="mb-3 text-[var(--type-h2)] font-semibold leading-tight text-ink">
          Couldn't open the prep.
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

  return (
    <PrepFlow
      data={data}
      step={step}
      setStep={setStep}
      questionIndex={questionIndex}
      setQuestionIndex={setQuestionIndex}
      picked={picked}
      setPicked={setPicked}
      submitted={submitted}
      setSubmitted={setSubmitted}
    />
  );
}

function PrepFlow({
  data,
  step,
  setStep,
  questionIndex,
  setQuestionIndex,
  picked,
  setPicked,
  submitted,
  setSubmitted,
}: {
  data: Extract<PrepResponse, { ok: true }>;
  step: Step;
  setStep: (s: Step) => void;
  questionIndex: number;
  setQuestionIndex: (n: number) => void;
  picked: number | null;
  setPicked: (n: number | null) => void;
  submitted: boolean;
  setSubmitted: (v: boolean) => void;
}) {
  const { lesson, prep } = data;
  const totalQs = prep.questions.length;
  const q = useMemo<MCQ | null>(
    () => prep.questions[questionIndex] ?? null,
    [prep.questions, questionIndex],
  );

  if (step === "primer") {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col px-5 py-8 sm:px-6 sm:py-10">
        <header className="mb-8">
          <p className="mb-3 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-momentum">
            <Sparkles className="h-3 w-3" aria-hidden /> Pre-lecture · 4-min prep
          </p>
          <h1 className="text-[var(--type-h1)] font-semibold leading-tight tracking-tight text-ink">
            {lesson.title}
          </h1>
          <p className="mt-1 text-xs text-ink-muted">{lesson.courseTitle}</p>
        </header>

        <section
          className="mb-8 rounded-card border border-momentum/30 bg-momentum/5 px-5 py-5 sm:px-6 sm:py-6"
          data-testid="prep-primer"
        >
          <p className="text-sm leading-relaxed text-ink">{prep.primer}</p>
        </section>

        <p className="mb-4 text-xs text-ink-muted">
          Three quick questions to warm you up — about a minute each.
        </p>

        <button
          type="button"
          onClick={() => {
            setStep("question");
            setQuestionIndex(0);
            setPicked(null);
            setSubmitted(false);
          }}
          className={cn(
            "self-start inline-flex items-center gap-1.5 rounded-pill",
            "bg-momentum px-5 py-2.5 text-sm font-bold text-white",
            "shadow-[var(--depth-1)]",
            "transition-all duration-150 ease-snap hover:bg-momentum-deep",
          )}
          data-testid="prep-start"
        >
          Start
          <ArrowRight className="h-4 w-4" />
        </button>
      </main>
    );
  }

  if (step === "done") {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col px-5 py-8 sm:px-6 sm:py-10">
        <header className="mb-8">
          <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
            Prep done
          </p>
          <h1 className="text-[var(--type-h1)] font-semibold leading-tight tracking-tight text-ink">
            You're warm.
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            When the lecture starts, the same banner on Today opens the
            companion — tap moments as they happen, no taking notes by
            hand.
          </p>
        </header>
        <div className="flex items-center gap-3">
          <Link
            href="/student/today"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-pill",
              "bg-momentum px-5 py-2.5 text-sm font-bold text-white",
              "shadow-[var(--depth-1)]",
              "transition-all duration-150 ease-snap hover:bg-momentum-deep",
            )}
            data-testid="prep-done-today"
          >
            Back to Today
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href={`/student/lecture/${lesson.id}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-momentum hover:text-momentum-deep"
          >
            <Radio className="h-3.5 w-3.5" /> Open companion now
          </Link>
        </div>
      </main>
    );
  }

  // step === "question"
  if (!q) {
    return null;
  }
  const correct = submitted && picked === q.correctIndex;
  const wrong = submitted && picked !== null && picked !== q.correctIndex;
  const isLast = questionIndex === totalQs - 1;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col px-5 py-8 sm:px-6 sm:py-10">
      <header className="mb-6">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          Prep · Q{questionIndex + 1} of {totalQs}
        </p>
        <h1 className="text-[var(--type-h2)] font-semibold leading-tight tracking-tight text-ink">
          {q.stem}
        </h1>
      </header>

      <ul className="space-y-2" data-testid="prep-options">
        {q.options.map((opt, i) => {
          const isPicked = picked === i;
          const isCorrect = submitted && i === q.correctIndex;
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
                data-testid={`prep-option-${i}`}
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
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                ) : null}
                {isWrongPick ? (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>

      {submitted ? (
        <p
          className={cn(
            "mt-4 text-xs leading-relaxed",
            correct ? "text-emerald-500" : "text-ink-muted",
          )}
          data-testid="prep-rationale"
        >
          {correct ? "Right. " : ""}
          {q.rationale}
        </p>
      ) : null}

      <div className="mt-6 flex items-center justify-between gap-3">
        <span className="text-[11px] text-ink-subtle">
          {submitted ? "" : "Pick one — feedback shows after you commit."}
        </span>
        {submitted ? (
          <button
            type="button"
            onClick={() => {
              if (isLast) {
                setStep("done");
              } else {
                setQuestionIndex(questionIndex + 1);
                setPicked(null);
                setSubmitted(false);
              }
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-pill",
              "bg-momentum px-4 py-2 text-xs font-bold text-white",
              "shadow-[var(--depth-1)]",
              "transition-all duration-150 ease-snap hover:bg-momentum-deep",
            )}
            data-testid="prep-next"
          >
            {isLast ? "Done" : "Next"}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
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
            data-testid="prep-submit"
          >
            Commit
          </button>
        )}
      </div>
    </main>
  );
}
