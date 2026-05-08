"use client";

import Link from "next/link";
import { useState } from "react";

type Concept = { id: string; name: string };

export type Guide = {
  conceptName: string;
  title: string;
  summary: string;
  sections: Array<{ heading: string; body: string }>;
  pitfalls: string[];
  selfCheck: string[];
  citations: Array<{ materialTitle: string; snippet: string }>;
};

type Phase =
  | { kind: "picker" }
  | { kind: "loading"; conceptId: string }
  | { kind: "ready"; conceptId: string; guide: Guide };

/**
 * GuideMode — long-form study guide synthesizer for the Tutor tab.
 *
 * Flow:
 *   1. picker  — pick a concept.
 *   2. loading — POST /api/student/tutor/[courseId]/guide.
 *   3. ready   — render: title / summary / 3–5 deep-dive sections /
 *                pitfalls list / self-check questions / citations.
 *                Two CTAs: "Download .md" (serializes the structured
 *                payload to markdown) + "Quiz me on this" → /tutor/quiz.
 *
 * One-shot generation, not chat. Slightly heavier than Explain — sections
 * are deeper and a self-check + pitfalls list make it usable as exam prep.
 */
export function GuideMode({
  courseId,
  concepts,
}: {
  courseId: string;
  concepts: Concept[];
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "picker" });
  const [error, setError] = useState<string | null>(null);

  async function build(concept: Concept) {
    setError(null);
    setPhase({ kind: "loading", conceptId: concept.id });
    try {
      const res = await fetch(`/api/student/tutor/${courseId}/guide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conceptId: concept.id }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as Guide;
      setPhase({ kind: "ready", conceptId: concept.id, guide: data });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
      setPhase({ kind: "picker" });
    }
  }

  if (concepts.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Atlas hasn&apos;t indexed concepts for this course yet.
      </div>
    );
  }

  if (phase.kind === "picker" || phase.kind === "loading") {
    const isLoading = phase.kind === "loading";
    const loadingId = isLoading ? phase.conceptId : null;
    return (
      <section className="space-y-4" aria-labelledby="guide-picker-title">
        <header className="space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
            Build a guide
          </p>
          <h2 id="guide-picker-title" className="text-xl font-medium">
            Pick a concept — Atlas will synthesize a downloadable study guide.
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
                  onClick={() => build(c)}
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
                    {thisLoading ? "Atlas is writing…" : "Build guide ›"}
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
    <GuideView
      guide={phase.guide}
      courseId={courseId}
      onRestart={() => setPhase({ kind: "picker" })}
    />
  );
}

export function GuideView({
  guide,
  courseId,
  onRestart,
}: {
  guide: Guide;
  courseId: string;
  onRestart?: () => void;
}) {
  const tutorBase = `/student/courses/${courseId}/mastery-path/tutor`;

  function downloadMarkdown() {
    const md = serializeToMarkdown(guide);
    const filename = `${slug(guide.conceptName) || "study-guide"}.md`;
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <article className="space-y-7">
      <header className="space-y-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          {guide.conceptName}
        </p>
        <h2 className="text-2xl font-medium leading-snug text-foreground">
          {guide.title}
        </h2>
        {guide.summary ? (
          <p className="text-sm leading-relaxed text-foreground/90">
            {guide.summary}
          </p>
        ) : null}
      </header>

      {guide.sections.length > 0 ? (
        <section className="space-y-4">
          {guide.sections.map((s, i) => (
            <section
              key={i}
              className="rounded-lg border border-border bg-card p-4"
            >
              <h3 className="text-sm font-semibold text-foreground">
                {s.heading}
              </h3>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-foreground/90">
                {s.body}
              </p>
            </section>
          ))}
        </section>
      ) : null}

      {guide.pitfalls.length > 0 ? (
        <section className="space-y-2">
          <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Common pitfalls
          </h3>
          <ul className="flex flex-col gap-1.5">
            {guide.pitfalls.map((p, i) => (
              <li
                key={i}
                className="
                  rounded-md border border-amber-500/30 bg-amber-500/5
                  px-3 py-2 text-sm text-foreground
                "
              >
                {p}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {guide.selfCheck.length > 0 ? (
        <section className="space-y-2">
          <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Self-check
          </h3>
          <ol className="flex flex-col gap-1.5">
            {guide.selfCheck.map((q, i) => (
              <li
                key={i}
                className="
                  flex gap-3 rounded-md border border-border bg-card
                  px-3 py-2 text-sm text-foreground
                "
              >
                <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">
                  Q{i + 1}
                </span>
                <span className="flex-1">{q}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {guide.citations.length > 0 ? (
        <section className="space-y-2">
          <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Sources
          </h3>
          <ul className="flex flex-col gap-2">
            {guide.citations.map((c, i) => (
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
        <button
          type="button"
          onClick={downloadMarkdown}
          className="
            inline-flex items-center gap-2 rounded-full bg-foreground px-4 py-2
            text-sm font-semibold text-background hover:opacity-90
          "
        >
          Download as .md
        </button>
        <Link
          href={`${tutorBase}/quiz`}
          className="rounded-full border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted/40"
        >
          Quiz me on this
        </Link>
        {onRestart ? (
          <button
            type="button"
            onClick={onRestart}
            className="rounded-full border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted/40"
          >
            Build another guide
          </button>
        ) : null}
      </div>
    </article>
  );
}

export function serializeToMarkdown(guide: Guide): string {
  const lines: string[] = [];
  lines.push(`# ${guide.title}`, "");
  if (guide.summary) {
    lines.push(guide.summary, "");
  }
  if (guide.sections.length > 0) {
    for (const s of guide.sections) {
      lines.push(`## ${s.heading}`, "");
      lines.push(s.body, "");
    }
  }
  if (guide.pitfalls.length > 0) {
    lines.push("## Common pitfalls", "");
    for (const p of guide.pitfalls) {
      lines.push(`- ${p}`);
    }
    lines.push("");
  }
  if (guide.selfCheck.length > 0) {
    lines.push("## Self-check", "");
    guide.selfCheck.forEach((q, i) => {
      lines.push(`${i + 1}. ${q}`);
    });
    lines.push("");
  }
  if (guide.citations.length > 0) {
    lines.push("## Sources", "");
    for (const c of guide.citations) {
      lines.push(`- **${c.materialTitle}** — "${c.snippet}"`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}
