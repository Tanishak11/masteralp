"use client";

import { useState } from "react";

type Concept = { id: string; name: string };

export type Question = {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
};

type Phase =
  | { kind: "picker" }
  | { kind: "loading"; conceptId: string }
  | { kind: "playing"; conceptName: string; questions: Question[] }
  | { kind: "summary"; conceptName: string; questions: Question[]; answers: number[] };

/**
 * QuizMode — structured 5-question MCQ drill for the Tutor tab.
 *
 * Three phases:
 *   1. picker  — student picks a concept from the course concept list.
 *   2. playing — five questions rendered one at a time, immediate
 *                correct/incorrect feedback after each pick.
 *   3. summary — score + per-question correctness + "Try another" CTA.
 *
 * Ephemeral: questions are generated on demand and not persisted. Distinct
 * from the session journey (which writes SessionQuestion rows) — Quiz mode
 * is a quick drill, not a study session.
 */
export function QuizMode({
  courseId,
  concepts,
}: {
  courseId: string;
  concepts: Concept[];
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "picker" });
  const [error, setError] = useState<string | null>(null);

  async function startQuiz(concept: Concept) {
    setError(null);
    setPhase({ kind: "loading", conceptId: concept.id });
    try {
      const res = await fetch(`/api/student/tutor/${courseId}/quiz`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conceptId: concept.id }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        conceptName: string;
        questions: Question[];
      };
      setPhase({
        kind: "playing",
        conceptName: data.conceptName,
        questions: data.questions,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
      setPhase({ kind: "picker" });
    }
  }

  if (concepts.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Atlas is still indexing your course. Check back once concepts have
        been promoted from the syllabus.
      </div>
    );
  }

  if (phase.kind === "picker" || phase.kind === "loading") {
    const isLoading = phase.kind === "loading";
    const loadingId = isLoading ? phase.conceptId : null;
    return (
      <section
        className="space-y-4"
        aria-labelledby="quiz-picker-title"
      >
        <header className="space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
            Quiz me
          </p>
          <h2 id="quiz-picker-title" className="text-xl font-medium">
            Pick a concept to drill — 5 questions, ~3 min.
          </h2>
        </header>
        {error ? (
          <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {concepts.map((c) => {
            const thisLoading = loadingId === c.id;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => startQuiz(c)}
                  className={`
                    flex w-full items-center justify-between gap-3 rounded-lg
                    border border-border bg-card px-4 py-3 text-left text-sm
                    transition-colors duration-150
                    hover:bg-muted/40
                    disabled:cursor-not-allowed disabled:opacity-50
                  `}
                >
                  <span className="font-medium text-foreground">{c.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {thisLoading ? "Generating…" : "Quiz me ›"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  if (phase.kind === "playing") {
    return (
      <QuizPlayer
        conceptName={phase.conceptName}
        questions={phase.questions}
        onComplete={(answers) =>
          setPhase({
            kind: "summary",
            conceptName: phase.conceptName,
            questions: phase.questions,
            answers,
          })
        }
      />
    );
  }

  // summary
  return (
    <QuizSummary
      conceptName={phase.conceptName}
      questions={phase.questions}
      answers={phase.answers}
      onRestart={() => setPhase({ kind: "picker" })}
    />
  );
}

export function QuizPlayer({
  conceptName,
  questions,
  onComplete,
}: {
  conceptName: string;
  questions: Question[];
  onComplete: (answers: number[]) => void;
}) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [answers, setAnswers] = useState<number[]>([]);

  const q = questions[index];
  if (!q) return null;
  const isLast = index === questions.length - 1;

  function handlePick(i: number) {
    if (revealed) return;
    setPicked(i);
    setRevealed(true);
  }

  function handleNext() {
    const nextAnswers = [...answers, picked ?? -1];
    setAnswers(nextAnswers);
    if (isLast) {
      onComplete(nextAnswers);
      return;
    }
    setIndex((i) => i + 1);
    setPicked(null);
    setRevealed(false);
  }

  return (
    <section className="space-y-4">
      <header className="flex items-baseline justify-between gap-3">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          Quizzing on {conceptName}
        </p>
        <p className="text-xs tabular-nums text-muted-foreground">
          {index + 1} / {questions.length}
        </p>
      </header>

      <p className="text-base leading-relaxed text-foreground">{q.prompt}</p>

      <ul className="flex flex-col gap-2">
        {q.options.map((opt, i) => {
          const isPicked = picked === i;
          const isCorrect = i === q.correctIndex;
          const showCorrect = revealed && isCorrect;
          const showWrong = revealed && isPicked && !isCorrect;
          return (
            <li key={i}>
              <button
                type="button"
                disabled={revealed}
                onClick={() => handlePick(i)}
                aria-pressed={isPicked}
                className={`
                  flex w-full items-center gap-3 rounded-xl border px-4 py-3
                  text-left text-sm leading-snug transition-colors duration-150
                  disabled:cursor-not-allowed
                  ${
                    showCorrect
                      ? "border-emerald-500/60 bg-emerald-500/10 text-foreground"
                      : showWrong
                        ? "border-destructive/60 bg-destructive/10 text-foreground"
                        : isPicked
                          ? "border-foreground/60 bg-muted/40 text-foreground"
                          : "border-border bg-card text-foreground hover:bg-muted/40"
                  }
                `}
              >
                <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                  {String.fromCharCode(65 + i)}
                </span>
                <span className="flex-1">{opt}</span>
                {showCorrect ? (
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    Correct
                  </span>
                ) : showWrong ? (
                  <span className="text-xs font-medium text-destructive">
                    Not quite
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={!revealed}
          onClick={handleNext}
          className={`
            rounded-full px-4 py-2 text-sm font-semibold transition-opacity
            disabled:cursor-not-allowed disabled:opacity-50
            bg-foreground text-background hover:opacity-90
          `}
        >
          {isLast ? "Finish ›" : "Next ›"}
        </button>
      </div>
    </section>
  );
}

export function QuizSummary({
  conceptName,
  questions,
  answers,
  onRestart,
}: {
  conceptName: string;
  questions: Question[];
  answers: number[];
  onRestart: () => void;
}) {
  const correct = questions.reduce(
    (acc, q, i) => acc + (answers[i] === q.correctIndex ? 1 : 0),
    0,
  );
  const pct = Math.round((correct / questions.length) * 100);

  return (
    <section className="space-y-5">
      <header className="space-y-1">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          Quiz complete · {conceptName}
        </p>
        <h2 className="text-2xl font-medium">
          {correct} of {questions.length} correct{"  "}
          <span className="text-muted-foreground">·{"  "}{pct}%</span>
        </h2>
      </header>

      <ol className="flex flex-col gap-2">
        {questions.map((q, i) => {
          const got = answers[i];
          const isCorrect = got === q.correctIndex;
          return (
            <li
              key={q.id}
              className="flex items-start gap-3 rounded-md border border-border bg-card px-3 py-2"
            >
              <span
                className={`
                  inline-flex h-6 w-6 shrink-0 items-center justify-center
                  rounded-full text-xs font-semibold
                  ${
                    isCorrect
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                      : "bg-destructive/15 text-destructive"
                  }
                `}
              >
                {isCorrect ? "✓" : "·"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm text-foreground">{q.prompt}</p>
                {!isCorrect ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Correct answer:{" "}
                    <span className="font-medium text-foreground">
                      {q.options[q.correctIndex]}
                    </span>
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onRestart}
          className="rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background hover:opacity-90"
        >
          Try another concept
        </button>
      </div>
    </section>
  );
}
