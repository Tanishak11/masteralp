"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Clock,
  BookOpen,
  ArrowRight,
  Loader2,
  PauseCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

import type { StrategistSuppression } from "@/lib/types/cohort";

/**
 * UX Wave 4 — suggested interventions with [Schedule] action.
 *
 * Each row carries the council's headline, rationale, target concepts,
 * estimated minutes, and a button that POSTs to
 * /api/professor/courses/[id]/interventions to materialize the
 * suggestion as a real Intervention row that students see in their
 * inbox.
 */

export type InterventionRow = {
  id: string;
  headline: string;
  rationale: string;
  targetConceptIds: string[];
  estimatedMinutes: number;
  workedExampleSnippets: string[];
  weekDay: string;
};

type Props = {
  courseId: string;
  interventions: InterventionRow[];
  /** Pillar 10 — when set, the Strategist call was skipped this run. */
  suppression?: StrategistSuppression | null;
};

export function InterventionScheduler({
  courseId,
  interventions,
  suppression,
}: Props) {
  return (
    <article className="rounded-card border border-border bg-card p-5 shadow-depth-1 space-y-3">
      <header className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted flex items-center gap-1.5">
          <Calendar className="h-3 w-3 text-progress-deep" />
          Suggested interventions this week
        </p>
        <Badge
          variant="outline"
          className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-border bg-card text-ink-muted"
        >
          {suppression ? "paused" : `${interventions.length} suggested`}
        </Badge>
      </header>
      {suppression ? (
        <div
          className="flex items-start gap-2 rounded-tile border border-thinking/30 bg-thinking-soft/40 px-3 py-2 text-xs leading-relaxed text-ink"
          data-testid="strategist-suppression-banner"
        >
          <PauseCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-thinking" aria-hidden />
          <div>
            <p className="font-semibold">Paused this week.</p>
            <p className="text-ink-muted">
              {suppression.nextAssessmentTitle}{" "}
              {suppression.daysUntil === 0
                ? "is today"
                : suppression.daysUntil === 1
                  ? "is tomorrow"
                  : `is in ${suppression.daysUntil} days`}
              . Atlas held off on fresh nudges so you&apos;re not piling on
              during exam crunch — they resume after the assessment closes.
            </p>
          </div>
        </div>
      ) : interventions.length === 0 ? (
        <p className="text-xs text-ink-muted">
          No interventions surfaced. Atlas only suggests when the cohort
          needs them — quiet weeks are good news.
        </p>
      ) : (
        <ul className="space-y-3">
          {interventions.slice(0, 5).map((iv) => (
            <InterventionItem key={iv.id} courseId={courseId} iv={iv} />
          ))}
        </ul>
      )}
    </article>
  );
}

function InterventionItem({ courseId, iv }: { courseId: string; iv: InterventionRow }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function schedule() {
    setBusy(true);
    try {
      const r = await fetch(`/api/professor/courses/${courseId}/interventions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          headline: iv.headline,
          rationale: iv.rationale,
          conceptIds: iv.targetConceptIds,
          estimatedMinutes: iv.estimatedMinutes,
          weekDay: iv.weekDay,
        }),
      });
      if (!r.ok) throw new Error(await r.text());
      toast.success("Scheduled — students will see this in their inbox.");
      router.refresh();
    } catch (err) {
      toast.error("Couldn't schedule — try again?", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <li className="rounded-tile border border-border bg-card p-3 space-y-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-ink-muted">
            <Badge
              variant="outline"
              className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-progress/30 bg-progress-soft text-progress-deep"
            >
              {iv.weekDay}
            </Badge>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" /> {iv.estimatedMinutes}m
            </span>
          </div>
          <p className="mt-1 text-sm font-bold text-ink-strong leading-snug">{iv.headline}</p>
          <p className="mt-1 text-xs text-ink-muted leading-snug">{iv.rationale}</p>
        </div>
        <Button
          size="sm"
          onClick={schedule}
          disabled={busy}
          className="rounded-pill brand-gradient text-white border-0 shadow-depth-1 gap-1.5 shrink-0"
        >
          {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <ArrowRight className="h-3 w-3" />}
          Schedule
        </Button>
      </div>
      {iv.workedExampleSnippets.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer text-[11px] font-semibold text-thinking inline-flex items-center gap-1.5">
            <BookOpen className="h-3 w-3" />
            {iv.workedExampleSnippets.length} worked example
            {iv.workedExampleSnippets.length === 1 ? "" : "s"} ready
          </summary>
          <ul
            className={cn(
              "mt-2 space-y-1.5 border-l-2 border-thinking/30 pl-3",
            )}
          >
            {iv.workedExampleSnippets.slice(0, 3).map((snippet, i) => (
              <li key={i} className="text-[12px] leading-snug text-ink">
                {snippet}
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}
