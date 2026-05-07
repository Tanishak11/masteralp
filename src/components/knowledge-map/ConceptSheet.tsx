"use client";

import { useMemo } from "react";
import Link from "next/link";

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { KnowledgeMapData, MapNode } from "@/lib/types/path";

import { buildPrereqChain } from "./prereq-chain";
import { PracticeButton } from "./PracticeButton";

/**
 * ConceptSheet — the side sheet that opens on Map node tap.
 *
 * Plan §4.5: shows everything we know about that concept — mastery,
 * exam relevance, prereqs (with mastery), downstream concepts, linked
 * materials, plus the two primary actions:
 *
 *   ▸ Practice this concept now
 *   ▸ Ask Atlas about it
 *
 * Pillar 7 §4.5 Focus Walk: a "Walk back through prereqs" section
 * lists the transitive prereq chain leading into this concept,
 * sorted foundation-first. Each row carries its own mastery + a
 * one-tap "Practice" so the student can step through the chain
 * before tackling the concept on top.
 */
export function ConceptSheet({
  node,
  data,
  open,
  onOpenChange,
  courseId,
}: {
  node: MapNode | null;
  data: KnowledgeMapData;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseId: string;
}) {
  const prereqChain = useMemo(
    () => (node ? buildPrereqChain(node, data) : []),
    [node, data],
  );

  if (!node) return null;
  const masteryPct = Math.round(node.masteryScore);
  const onExam = node.examCoverage.length > 0;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="
          flex w-full flex-col gap-6 overflow-y-auto
          sm:max-w-[400px]
        "
      >
        <header className="flex flex-col gap-2">
          <SheetTitle className="sr-only">{node.label}</SheetTitle>
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
            Concept
          </p>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-xl font-medium leading-snug text-foreground">
              {node.label}
            </h2>
            <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
              ⊙ {masteryPct}%
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            {node.weekIndex >= 1
              ? `Week ${node.weekIndex}`
              : "Outside the syllabus weeks"}
            {" · "}
            <span className="capitalize">
              {node.masteryState.replace("_", " ")}
            </span>
          </p>
        </header>

        {/* Exam coverage. */}
        {onExam ? (
          <section className="flex flex-col gap-2">
            <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              On
            </h3>
            <ul className="flex flex-col gap-1">
              {node.examCoverage.map((e) => (
                <li
                  key={e.examKeyDateId}
                  className="text-sm text-foreground"
                >
                  {e.examTitle}
                  {e.weight > 0 ? (
                    <span className="ml-2 text-xs text-muted-foreground">
                      weighted {Math.round(e.weight * 100)}%
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* Mastery bar — single token visual. */}
        <section className="flex flex-col gap-2">
          <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Where you stand
          </h3>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuenow={masteryPct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-[var(--accent-momentum,#FF9600)] transition-[width] duration-300"
              style={{ width: `${masteryPct}%` }}
            />
          </div>
        </section>

        {/* Focus Walk — transitive prereq chain (Pillar 7 §4.5). */}
        {prereqChain.length > 0 ? (
          <section
            className="flex flex-col gap-2"
            data-testid="concept-sheet-prereq-chain"
          >
            <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Walk back through prereqs
            </h3>
            <p className="text-xs text-muted-foreground">
              {prereqChain.length === 1
                ? "One concept this builds on. Master it first."
                : `${prereqChain.length} concepts this builds on, foundation first.`}
            </p>
            <ol className="flex flex-col gap-1.5">
              {prereqChain.map((p, i) => {
                const pct = Math.round(p.masteryScore);
                return (
                  <li
                    key={p.id}
                    className="
                      flex items-center justify-between gap-2 rounded-md
                      border border-border bg-[var(--surface-canvas,white)] px-2.5 py-1.5
                    "
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="shrink-0 rounded-full bg-muted px-1.5 py-px text-[10px] font-semibold tabular-nums text-muted-foreground">
                        {i + 1}
                      </span>
                      <span className="min-w-0 truncate text-sm text-foreground">
                        {p.label}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-[11px] tabular-nums text-muted-foreground">
                        {pct}%
                      </span>
                      <PracticeButton
                        courseId={courseId}
                        conceptId={p.conceptId}
                        testId={`prereq-practice-${p.conceptId}`}
                        className="
                          inline-flex items-center rounded-pill border border-border
                          px-2 py-0.5 text-[11px] font-semibold text-foreground
                          hover:bg-muted/40 disabled:opacity-60
                        "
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

        {/* Actions. */}
        <div className="mt-auto flex flex-col gap-2">
          <PracticeButton
            courseId={courseId}
            conceptId={node.conceptId}
            className="
              inline-flex items-center justify-center gap-2 rounded-full
              bg-[var(--accent-momentum,#FF9600)] px-4 py-2.5
              text-sm font-semibold text-stone-900
              transition-transform duration-150 hover:translate-y-[-1px]
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
              disabled:opacity-60
            "
          >
            ▸ Practice this concept now
          </PracticeButton>
          <Link
            href={`/student/courses/${courseId}/mastery-path/tutor?q=${encodeURIComponent(`Explain ${node.label}.`)}&conceptId=${node.conceptId}`}
            className="
              inline-flex items-center justify-center gap-2 rounded-full
              border border-border px-4 py-2 text-sm
              text-muted-foreground hover:text-foreground
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
            "
          >
            Ask Atlas about it
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
}

