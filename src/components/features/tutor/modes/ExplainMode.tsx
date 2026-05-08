"use client";

import Link from "next/link";
import { useState } from "react";

type Concept = { id: string; name: string };

type Explanation = {
  conceptName: string;
  oneLine: string;
  whyItMatters: string;
  keyIdeas: Array<{ heading: string; explanation: string }>;
  example: string;
  citations: Array<{ materialTitle: string; snippet: string }>;
};

type Phase =
  | { kind: "picker" }
  | { kind: "loading"; conceptId: string }
  | { kind: "ready"; conceptId: string; explanation: Explanation };

/**
 * ExplainMode — structured concept explainer for the Tutor tab.
 *
 * Flow:
 *   1. picker   — pick a concept from the course concept list.
 *   2. loading  — POST /api/student/tutor/[courseId]/explain.
 *   3. ready    — render a structured explanation:
 *                   • One-line definition
 *                   • Why it matters
 *                   • Key ideas (2–4 sub-sections)
 *                   • Worked example
 *                   • Source citations from grounded materials
 *                   • Two follow-up CTAs: "Quiz me on this" → /tutor/quiz,
 *                     "Cram this" → /tutor/cram (the picker on those tabs
 *                     pre-selects the same concept on next visit via the
 *                     student's working memory; no plumbing needed today).
 *
 * One-shot generation — not chat. Each "Try another concept" goes back to
 * the picker.
 */
export function ExplainMode({
  courseId,
  concepts,
}: {
  courseId: string;
  concepts: Concept[];
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "picker" });
  const [error, setError] = useState<string | null>(null);

  async function explain(concept: Concept) {
    setError(null);
    setPhase({ kind: "loading", conceptId: concept.id });
    try {
      const res = await fetch(`/api/student/tutor/${courseId}/explain`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conceptId: concept.id }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as Explanation;
      setPhase({ kind: "ready", conceptId: concept.id, explanation: data });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
      setPhase({ kind: "picker" });
    }
  }

  if (concepts.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Atlas hasn&apos;t indexed concepts for this course yet. Check back
        once your professor publishes a syllabus.
      </div>
    );
  }

  if (phase.kind === "picker" || phase.kind === "loading") {
    const isLoading = phase.kind === "loading";
    const loadingId = isLoading ? phase.conceptId : null;
    return (
      <section className="space-y-4" aria-labelledby="explain-picker-title">
        <header className="space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
            Explain
          </p>
          <h2 id="explain-picker-title" className="text-xl font-medium">
            Pick a concept — Atlas will explain it grounded in your course materials.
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
                  onClick={() => explain(c)}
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
                    {thisLoading ? "Atlas is reading…" : "Explain ›"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  return (
    <ExplanationView
      explanation={phase.explanation}
      courseId={courseId}
      onRestart={() => setPhase({ kind: "picker" })}
    />
  );
}

function ExplanationView({
  explanation,
  courseId,
  onRestart,
}: {
  explanation: Explanation;
  courseId: string;
  onRestart: () => void;
}) {
  const tutorBase = `/student/courses/${courseId}/mastery-path/tutor`;
  return (
    <article className="space-y-6">
      <header className="space-y-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          {explanation.conceptName}
        </p>
        <h2 className="text-2xl font-medium leading-snug text-foreground">
          {explanation.oneLine}
        </h2>
      </header>

      {explanation.whyItMatters ? (
        <section className="space-y-1">
          <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Why it matters
          </h3>
          <p className="text-sm leading-relaxed text-foreground/90">
            {explanation.whyItMatters}
          </p>
        </section>
      ) : null}

      {explanation.keyIdeas.length > 0 ? (
        <section className="space-y-3">
          <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Key ideas
          </h3>
          <ol className="flex flex-col gap-3">
            {explanation.keyIdeas.map((idea, i) => (
              <li
                key={i}
                className="rounded-lg border border-border bg-card p-4"
              >
                <h4 className="text-sm font-semibold text-foreground">
                  {idea.heading}
                </h4>
                <p className="mt-1 text-sm leading-relaxed text-foreground/90">
                  {idea.explanation}
                </p>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {explanation.example ? (
        <section className="space-y-1">
          <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Worked example
          </h3>
          <p className="text-sm leading-relaxed text-foreground/90">
            {explanation.example}
          </p>
        </section>
      ) : null}

      {explanation.citations.length > 0 ? (
        <section className="space-y-2">
          <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Sources Atlas read
          </h3>
          <ul className="flex flex-col gap-2">
            {explanation.citations.map((c, i) => (
              <li
                key={i}
                className="rounded-md border border-border/70 bg-card/60 px-3 py-2 text-xs"
              >
                <p className="font-medium text-foreground">{c.materialTitle}</p>
                <p className="mt-1 leading-relaxed text-muted-foreground">
                  &ldquo;{c.snippet}&rdquo;
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <Link
          href={`${tutorBase}/quiz`}
          className="rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background hover:opacity-90"
        >
          Quiz me on this
        </Link>
        <Link
          href={`${tutorBase}/cram`}
          className="rounded-full border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted/40"
        >
          Cram this
        </Link>
        <button
          type="button"
          onClick={onRestart}
          className="rounded-full border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted/40"
        >
          Try another concept
        </button>
      </div>
    </article>
  );
}
