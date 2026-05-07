"use client";

import { useMemo } from "react";

import type { KnowledgeMapData } from "@/lib/types/path";

import { buildPrereqChain } from "./prereq-chain";
import { PracticeButton } from "./PracticeButton";

/**
 * PrereqLadder — the Map page in ladder form.
 *
 * Promotes the prereq chain (previously buried inside ConceptSheet's
 * "Walk back through prereqs" section) to be the primary surface of
 * the Map. The DAG and filter chips are intentionally gone — the
 * organizing principle here is "what foundations does the active
 * focus concept rest on, and how solid are they?"
 *
 * Sections, top-to-bottom:
 *   1. Focus header — current concept + mastery + short framing line.
 *   2. Foundations — the prereq chain, foundation first, with mastery
 *      bars and "Practice" CTAs that launch a session on each prereq.
 *   3. The focus — primary "Practice this concept now" button.
 *   4. What this unlocks — read-only list of immediate dependents.
 */
export function PrereqLadder({
  data,
  courseId,
  focusConceptId,
}: {
  data: KnowledgeMapData;
  courseId: string;
  focusConceptId: string | null;
}) {
  const focusNode = useMemo(
    () =>
      focusConceptId
        ? data.nodes.find((n) => n.conceptId === focusConceptId) ?? null
        : null,
    [data.nodes, focusConceptId],
  );
  const chain = useMemo(
    () => (focusNode ? buildPrereqChain(focusNode, data) : []),
    [focusNode, data],
  );
  const dependents = useMemo(() => {
    if (!focusNode) return [];
    const dependentIds = new Set(
      data.edges
        .filter((e) => e.sourceId === focusNode.id)
        .map((e) => e.targetId),
    );
    return data.nodes.filter((n) => dependentIds.has(n.id));
  }, [focusNode, data]);

  if (!focusNode) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-center">
        <p className="text-sm text-muted-foreground">
          Once you start a path, this is where the foundations behind your
          focus concept will appear.
        </p>
      </div>
    );
  }

  const focusPct = Math.round(focusNode.masteryScore);

  return (
    <div className="flex flex-col gap-6">
      <section
        className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4"
        data-testid="ladder-focus-header"
      >
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          Focusing on
        </p>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xl font-medium leading-snug text-foreground">
            {focusNode.label}
          </h2>
          <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
            ⊙ {focusPct}%
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          {chain.length === 0
            ? "Foundation concept — nothing comes before this."
            : `Your path can revert to these ${chain.length} prereq${chain.length === 1 ? "" : "s"} if mastery drops.`}
        </p>
      </section>

      {chain.length > 0 ? (
        <section
          className="flex flex-col gap-2"
          data-testid="ladder-prereqs"
        >
          <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Foundations · foundation first
          </h3>
          <ol className="flex flex-col gap-1.5">
            {chain.map((p, i) => {
              const pct = Math.round(p.masteryScore);
              return (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-3 rounded-md border border-border bg-card px-3 py-2"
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
                      testId={`ladder-practice-${p.conceptId}`}
                      className="inline-flex items-center rounded-pill border border-border px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-muted/40 disabled:opacity-60"
                    >
                      Practice
                    </PracticeButton>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      <section
        className="flex flex-col gap-2"
        data-testid="ladder-focus-cta"
      >
        <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
          The focus
        </h3>
        <PracticeButton
          courseId={courseId}
          conceptId={focusNode.conceptId}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--accent-momentum,#FF9600)] px-4 py-2.5 text-sm font-semibold text-stone-900 transition-transform duration-150 hover:translate-y-[-1px] disabled:opacity-60"
        >
          Practice {focusNode.label} now
        </PracticeButton>
      </section>

      {dependents.length > 0 ? (
        <section
          className="flex flex-col gap-2"
          data-testid="ladder-dependents"
        >
          <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            What this unlocks
          </h3>
          <ul className="flex flex-col gap-1.5">
            {dependents.map((d) => (
              <li
                key={d.id}
                className="flex items-center justify-between gap-2 rounded-md border border-border bg-card/60 px-3 py-2"
              >
                <span className="min-w-0 truncate text-sm text-muted-foreground">
                  {d.label}
                </span>
                <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                  {Math.round(d.masteryScore)}%
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
