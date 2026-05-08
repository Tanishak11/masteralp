"use client";

import { useState } from "react";

type Concept = { id: string; name: string };

type DueCard = {
  flashcardId: string;
  front: string;
  back: string;
  concept: { id: string; name: string } | null;
  state: "new" | "review";
};

type Phase =
  | { kind: "picker" }
  | { kind: "loading"; conceptId: string; step: "generating" | "fetching" }
  | { kind: "review"; conceptName: string; cards: DueCard[] }
  | { kind: "summary"; conceptName: string; reviewed: number; gradeCounts: { again: number; hard: number; good: number } };

type Grade = 0 | 1 | 2;

const GRADE_LABEL: Record<Grade, "Again" | "Hard" | "Good"> = {
  0: "Again",
  1: "Hard",
  2: "Good",
};

/**
 * CramMode — flashcard review surface for the Tutor tab.
 *
 * Reuses the existing flashcard infra:
 *   - POST /api/student/flashcards/[courseId]/generate   (create a deck)
 *   - GET  /api/student/flashcards/[courseId]/due        (load cards due now)
 *   - POST /api/student/flashcard-reviews/[flashcardId]  (record SM-2 grade)
 *
 * Three phases:
 *   1. picker  — pick a concept.
 *   2. review  — flip card to reveal back, grade Again / Hard / Good
 *                (grades 0–2 of SM-2; "Easy" is omitted to keep the UX
 *                quick — students who grade Good still feed the schedule).
 *   3. summary — count + per-grade breakdown + restart.
 *
 * If a concept has no flashcards yet, the Loading phase generates them
 * before fetching the due queue.
 */
export function CramMode({
  courseId,
  concepts,
}: {
  courseId: string;
  concepts: Concept[];
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "picker" });
  const [error, setError] = useState<string | null>(null);

  async function startCram(concept: Concept) {
    setError(null);
    setPhase({ kind: "loading", conceptId: concept.id, step: "fetching" });

    try {
      // 1. Try the due queue first — cards may already exist.
      let due = await fetchDue(courseId, concept.id);

      // 2. If empty, generate a fresh deck and re-fetch.
      if (due.length === 0) {
        setPhase({ kind: "loading", conceptId: concept.id, step: "generating" });
        await generateDeck(courseId, concept.id, 8);
        due = await fetchDue(courseId, concept.id);
      }

      if (due.length === 0) {
        throw new Error("No cards available for this concept yet.");
      }

      setPhase({ kind: "review", conceptName: concept.name, cards: due });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
      setPhase({ kind: "picker" });
    }
  }

  if (concepts.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        No concepts indexed for this course yet — flashcards will be generated
        once concepts are promoted from the syllabus.
      </div>
    );
  }

  if (phase.kind === "picker" || phase.kind === "loading") {
    const isLoading = phase.kind === "loading";
    const loadingId = isLoading ? phase.conceptId : null;
    const loadingStep = isLoading ? phase.step : null;
    return (
      <section className="space-y-4" aria-labelledby="cram-picker-title">
        <header className="space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
            Cram
          </p>
          <h2 id="cram-picker-title" className="text-xl font-medium">
            Pick a concept to refresh — flashcards on the front, your call on the back.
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
                  onClick={() => startCram(c)}
                  className="
                    flex w-full items-center justify-between gap-3 rounded-lg
                    border border-border bg-card px-4 py-3 text-left text-sm
                    transition-colors duration-150
                    hover:bg-muted/40
                    disabled:cursor-not-allowed disabled:opacity-50
                  "
                >
                  <span className="font-medium text-foreground">{c.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {thisLoading
                      ? loadingStep === "generating"
                        ? "Generating deck…"
                        : "Loading…"
                      : "Cram ›"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  if (phase.kind === "review") {
    return (
      <CardReviewer
        conceptName={phase.conceptName}
        cards={phase.cards}
        onComplete={(gradeCounts) =>
          setPhase({
            kind: "summary",
            conceptName: phase.conceptName,
            reviewed: gradeCounts.again + gradeCounts.hard + gradeCounts.good,
            gradeCounts,
          })
        }
      />
    );
  }

  // summary
  return (
    <CramSummary
      conceptName={phase.conceptName}
      reviewed={phase.reviewed}
      gradeCounts={phase.gradeCounts}
      onRestart={() => setPhase({ kind: "picker" })}
    />
  );
}

function CardReviewer({
  conceptName,
  cards,
  onComplete,
}: {
  conceptName: string;
  cards: DueCard[];
  onComplete: (gradeCounts: { again: number; hard: number; good: number }) => void;
}) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [counts, setCounts] = useState({ again: 0, hard: 0, good: 0 });

  const card = cards[index];
  if (!card) return null;
  const isLast = index === cards.length - 1;

  async function grade(g: Grade) {
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/student/flashcard-reviews/${card.flashcardId}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ grade: g }),
        },
      );
      if (!res.ok) {
        // Best-effort: log + continue. Don't block the student's
        // momentum on a single review-write failure.
        console.warn("flashcard review write failed", res.status);
      }
    } catch (err) {
      console.warn("flashcard review write threw", err);
    }

    const nextCounts =
      g === 0
        ? { ...counts, again: counts.again + 1 }
        : g === 1
          ? { ...counts, hard: counts.hard + 1 }
          : { ...counts, good: counts.good + 1 };
    setCounts(nextCounts);

    if (isLast) {
      onComplete(nextCounts);
      return;
    }
    setIndex((i) => i + 1);
    setFlipped(false);
    setSubmitting(false);
  }

  return (
    <section className="space-y-4">
      <header className="flex items-baseline justify-between gap-3">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          Cramming on {conceptName}
        </p>
        <p className="text-xs tabular-nums text-muted-foreground">
          {index + 1} / {cards.length}
        </p>
      </header>

      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        className="
          flex w-full min-h-[200px] flex-col items-center justify-center gap-2
          rounded-2xl border border-border bg-card px-6 py-8 text-center
          transition-colors duration-150 hover:bg-muted/30
        "
      >
        <span className="text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          {flipped ? "Back" : "Front"} · click to flip
        </span>
        <span className="text-lg font-medium leading-snug text-foreground">
          {flipped ? card.back : card.front}
        </span>
      </button>

      {flipped ? (
        <div className="flex justify-center gap-3">
          {([0, 1, 2] as Grade[]).map((g) => (
            <button
              key={g}
              type="button"
              disabled={submitting}
              onClick={() => grade(g)}
              className={`
                rounded-full border px-4 py-2 text-sm font-medium transition-colors duration-150
                disabled:cursor-not-allowed disabled:opacity-50
                ${
                  g === 0
                    ? "border-destructive/40 text-destructive hover:bg-destructive/10"
                    : g === 1
                      ? "border-amber-500/40 text-amber-700 hover:bg-amber-500/10 dark:text-amber-400"
                      : "border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
                }
              `}
            >
              {GRADE_LABEL[g]}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-center text-xs text-muted-foreground">
          Read the front, picture the answer, then flip.
        </p>
      )}
    </section>
  );
}

function CramSummary({
  conceptName,
  reviewed,
  gradeCounts,
  onRestart,
}: {
  conceptName: string;
  reviewed: number;
  gradeCounts: { again: number; hard: number; good: number };
  onRestart: () => void;
}) {
  return (
    <section className="space-y-5">
      <header className="space-y-1">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          Cram complete · {conceptName}
        </p>
        <h2 className="text-2xl font-medium">{reviewed} cards reviewed</h2>
        <p className="text-sm text-muted-foreground">
          Atlas reschedules each card based on your call — Good pushes it out,
          Hard pulls it closer, Again brings it back fast.
        </p>
      </header>

      <div className="grid grid-cols-3 gap-3">
        <SummaryCell label="Again" count={gradeCounts.again} tone="destructive" />
        <SummaryCell label="Hard" count={gradeCounts.hard} tone="amber" />
        <SummaryCell label="Good" count={gradeCounts.good} tone="emerald" />
      </div>

      <div>
        <button
          type="button"
          onClick={onRestart}
          className="rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background hover:opacity-90"
        >
          Cram another concept
        </button>
      </div>
    </section>
  );
}

function SummaryCell({
  label,
  count,
  tone,
}: {
  label: string;
  count: number;
  tone: "destructive" | "amber" | "emerald";
}) {
  const toneClass =
    tone === "destructive"
      ? "border-destructive/30 text-destructive"
      : tone === "amber"
        ? "border-amber-500/30 text-amber-700 dark:text-amber-400"
        : "border-emerald-500/30 text-emerald-700 dark:text-emerald-400";
  return (
    <div className={`rounded-lg border bg-card p-3 text-center ${toneClass}`}>
      <p className="text-xs font-medium uppercase tracking-[0.12em]">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{count}</p>
    </div>
  );
}

async function fetchDue(courseId: string, conceptId: string): Promise<DueCard[]> {
  const url = `/api/student/flashcards/${courseId}/due?conceptId=${encodeURIComponent(conceptId)}&limit=20`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Could not load flashcards (${res.status})`);
  }
  const data = (await res.json()) as { cards: DueCard[] };
  return data.cards;
}

async function generateDeck(
  courseId: string,
  conceptId: string,
  count: number,
): Promise<void> {
  const res = await fetch(`/api/student/flashcards/${courseId}/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ conceptId, count }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || `Could not generate deck (${res.status})`);
  }
}
