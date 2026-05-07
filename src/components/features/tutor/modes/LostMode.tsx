"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { buildPrereqChain } from "@/components/knowledge-map/prereq-chain";
import { PracticeButton } from "@/components/knowledge-map/PracticeButton";
import type { KnowledgeMapData, MapNode } from "@/lib/types/path";

type Phase =
  | { kind: "picker" }
  | { kind: "diagnostic"; stuckConceptId: string };

/**
 * LostMode — diagnostic flow for the Tutor tab's "I'm lost" mode.
 *
 * The student picks the concept they got stuck on. Atlas walks BACK
 * through prerequisites and surfaces the strongest mastered foundation
 * as the entry point — the rationale being: when a concept feels
 * incomprehensible, the cause is almost always a wobbly prereq, not
 * the concept itself.
 *
 * Layout:
 *   1. picker     — concept list, framed as "where did you get stuck?".
 *   2. diagnostic — three sections:
 *        a) Stuck concept header (mastery + framing).
 *        b) "Start back here" — the strongest mastered prereq with a
 *           prominent Practice CTA. Falls back to the deepest foundation
 *           if no prereq is mastered.
 *        c) The full chain from foundation → stuck, foundation-first,
 *           with mastery bars + per-rung Practice CTA so the student
 *           can climb through.
 *
 * Pure client logic on top of KnowledgeMapData passed in from the
 * server — no new endpoint.
 */
export function LostMode({
  courseId,
  data,
}: {
  courseId: string;
  data: KnowledgeMapData;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "picker" });

  // Sort concepts foundation-first so the picker reads naturally — the
  // student is most likely to get stuck on something deep.
  const orderedNodes = useMemo(
    () =>
      [...data.nodes].sort((a, b) => {
        if (a.prereqDepth !== b.prereqDepth) return a.prereqDepth - b.prereqDepth;
        return a.label.localeCompare(b.label);
      }),
    [data.nodes],
  );

  if (data.nodes.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Atlas hasn&apos;t built the concept map for this course yet — the
        diagnostic needs prerequisite data to surface a starting point.
      </div>
    );
  }

  if (phase.kind === "picker") {
    return (
      <section className="space-y-4" aria-labelledby="lost-picker-title">
        <header className="space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
            I&apos;m lost
          </p>
          <h2 id="lost-picker-title" className="text-xl font-medium">
            Where did you get stuck? Atlas will walk back to a solid starting point.
          </h2>
        </header>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {orderedNodes.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() =>
                  setPhase({ kind: "diagnostic", stuckConceptId: n.id })
                }
                className="
                  flex w-full items-center justify-between gap-3 rounded-lg
                  border border-border bg-card px-4 py-3 text-left text-sm
                  transition-colors duration-150 hover:bg-muted/40
                "
              >
                <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                  {n.label}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {Math.round(n.masteryScore)}%
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <Diagnostic
      data={data}
      stuckConceptId={phase.stuckConceptId}
      courseId={courseId}
      onRestart={() => setPhase({ kind: "picker" })}
    />
  );
}

function Diagnostic({
  data,
  stuckConceptId,
  courseId,
  onRestart,
}: {
  data: KnowledgeMapData;
  stuckConceptId: string;
  courseId: string;
  onRestart: () => void;
}) {
  const stuck = useMemo(
    () => data.nodes.find((n) => n.id === stuckConceptId) ?? null,
    [data.nodes, stuckConceptId],
  );
  const chain = useMemo(
    () => (stuck ? buildPrereqChain(stuck, data) : []),
    [stuck, data],
  );
  const startHere = useMemo(() => pickStartHere(chain), [chain]);

  if (!stuck) return null;

  const stuckPct = Math.round(stuck.masteryScore);

  return (
    <article className="space-y-6">
      <header className="space-y-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          Stuck on
        </p>
        <h2 className="text-2xl font-medium leading-snug text-foreground">
          {stuck.label}
        </h2>
        <p className="text-sm text-muted-foreground">
          Currently {stuckPct}% mastery.{" "}
          {chain.length === 0
            ? "This is a foundation concept — there's no prereq to back up to."
            : "Atlas walked back through its prereqs to find a stable place to restart."}
        </p>
      </header>

      {startHere ? (
        <section className="space-y-2 rounded-xl border border-border bg-card p-5">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Start back here
          </p>
          <h3 className="text-lg font-semibold text-foreground">
            {startHere.label}
          </h3>
          <p className="text-sm text-muted-foreground">
            {startHere.masteryState === "mastered"
              ? `You're solid here (${Math.round(startHere.masteryScore)}%). Re-anchor on this, then climb forward.`
              : startHere.masteryState === "in_progress"
                ? `Strongest of your foundations (${Math.round(startHere.masteryScore)}%). Tighten this up first.`
                : `Lowest-depth prereq. Atlas will rebuild from here.`}
          </p>
          <PracticeButton
            courseId={courseId}
            conceptId={startHere.conceptId}
            className="
              mt-2 inline-flex items-center gap-2 rounded-full
              bg-foreground px-4 py-2 text-sm font-semibold text-background
              hover:opacity-90 disabled:opacity-60
            "
          >
            Practice {startHere.label}
          </PracticeButton>
        </section>
      ) : null}

      {chain.length > 0 ? (
        <section className="space-y-2">
          <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            The path back to {stuck.label}
          </h3>
          <ol className="flex flex-col gap-1.5">
            {chain.map((p, i) => {
              const pct = Math.round(p.masteryScore);
              const isStartHere = startHere?.id === p.id;
              return (
                <li
                  key={p.id}
                  className={`
                    flex items-center justify-between gap-3 rounded-md border bg-card
                    px-3 py-2
                    ${isStartHere ? "border-foreground/40" : "border-border"}
                  `}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-foreground">
                        {p.label}
                      </p>
                      <div
                        className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted"
                        role="progressbar"
                        aria-valuenow={pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div
                          className="h-full rounded-full bg-[var(--accent-momentum,#FF9600)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="text-[11px] tabular-nums text-muted-foreground">
                      {pct}%
                    </span>
                    <PracticeButton
                      courseId={courseId}
                      conceptId={p.conceptId}
                      className="
                        inline-flex items-center rounded-full border border-border
                        px-2.5 py-1 text-[11px] font-semibold text-foreground
                        hover:bg-muted/40 disabled:opacity-60
                      "
                    >
                      Practice
                    </PracticeButton>
                  </div>
                </li>
              );
            })}
            <li className="rounded-md border border-dashed border-border bg-card/40 px-3 py-2 text-sm text-muted-foreground">
              <span className="text-foreground/80">
                {chain.length + 1}. {stuck.label}
              </span>{" "}
              · {stuckPct}% · the goal
            </li>
          </ol>
        </section>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <Link
          href={`/student/courses/${courseId}/mastery-path/tutor/explain`}
          className="rounded-full border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted/40"
        >
          Explain {stuck.label} instead
        </Link>
        <button
          type="button"
          onClick={onRestart}
          className="rounded-full border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted/40"
        >
          Pick a different stuck concept
        </button>
      </div>
    </article>
  );
}

/**
 * "Start back here" picker: prefer the deepest mastered prereq in the
 * chain (so we re-anchor as close to the goal as possible). When no
 * prereq is mastered, fall back to the strongest in-progress; if all
 * are unstarted, fall back to the foundation (lowest prereqDepth).
 */
function pickStartHere(chain: MapNode[]): MapNode | null {
  if (chain.length === 0) return null;
  const mastered = chain.filter((n) => n.masteryState === "mastered");
  if (mastered.length > 0) {
    return mastered.reduce((acc, n) =>
      n.prereqDepth > acc.prereqDepth ? n : acc,
    );
  }
  const inProgress = chain.filter((n) => n.masteryState === "in_progress");
  if (inProgress.length > 0) {
    return inProgress.reduce((acc, n) =>
      n.masteryScore > acc.masteryScore ? n : acc,
    );
  }
  // Everything unstarted — start at the deepest foundation.
  return chain.reduce((acc, n) => (n.prereqDepth < acc.prereqDepth ? n : acc));
}
