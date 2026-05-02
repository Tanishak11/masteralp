"use client";

import Link from "next/link";

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { MapNode } from "@/lib/types/path";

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
 * For P7 MVP we render the *core* surface: title, mastery bar, exam
 * coverage list, and the two action buttons (action wiring deferred —
 * "Practice this concept now" routes to /session?conceptId=…; "Ask"
 * routes to /tutor?q=...).
 *
 * Prereq + downstream concept rollups land in the next P7 turn.
 */
export function ConceptSheet({
  node,
  open,
  onOpenChange,
  courseId,
}: {
  node: MapNode | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseId: string;
}) {
  if (!node) return null;
  const masteryPct = Math.round(node.masteryScore * 100);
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

        {/* Actions. */}
        <div className="mt-auto flex flex-col gap-2">
          <Link
            href={`/student/courses/${courseId}/mastery-path/session?conceptId=${node.conceptId}`}
            className="
              inline-flex items-center justify-center gap-2 rounded-full
              bg-[var(--accent-momentum,#FF9600)] px-4 py-2.5
              text-sm font-semibold text-stone-900
              transition-transform duration-150 hover:translate-y-[-1px]
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
            "
          >
            ▸ Practice this concept now
          </Link>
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
