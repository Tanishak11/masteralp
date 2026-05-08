import Link from "next/link";
import { ArrowRight, Sparkles, TrendingUp, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MasteryCard } from "@/components/features/mastery/mastery-card";
import { EmptyState } from "@/components/layout/empty-state";
import type {
  WeekOverviewConceptScore,
  WeekOverviewStudentMastery,
} from "@/lib/services/syllabus-week-overview";

// ───────────────────────────────────────────────────────────────────────────
//  WeekMasterySpotlight
//
//  Hero-weight card on the student week-first class home. Shows:
//    - Up to 3 weakest concepts for the current week (each with a MasteryCard
//      mini-bar so the student sees their current state at a glance)
//    - 1 "emerging strength" (a concept climbing but not yet MASTERED)
//    - Primary CTA: "Start this week's focus session" → routes to Mastery
//      Path scoped to the course (Phase 2 will add ?week=N filter so the
//      landing bucket is "On deck this week").
//
//  Empty state: if the week has no mastery data yet (new student, brand-new
//  course) we show a warm invite to take the first assessment.
// ───────────────────────────────────────────────────────────────────────────

export interface WeekMasterySpotlightProps {
  courseId: string;
  weekNumber: number;
  weekTitle: string | null;
  mastery: WeekOverviewStudentMastery | null;
  /** When there's nothing to study here (no concepts linked, or already mastered). */
  allCaughtUp?: boolean;
}

function formatScore(score: number): string {
  return `${Math.round(score)}%`;
}

function RowConcept({ score }: { score: WeekOverviewConceptScore }) {
  return (
    <MasteryCard
      name={score.name}
      score={Math.round(score.score)}
      level={score.level}
      hasMisconceptions={score.hasMisconceptions}
      isUnstable={score.isUnstable}
    />
  );
}

export function WeekMasterySpotlight({
  courseId,
  weekNumber,
  weekTitle,
  mastery,
  allCaughtUp = false,
}: WeekMasterySpotlightProps) {
  const topWeak = mastery?.topWeakConcepts ?? [];
  const emerging = mastery?.emergingStrengths ?? [];
  const hasAnyData = (mastery?.conceptScores.length ?? 0) > 0;

  // Scope the session start to this course. Phase 2 mastery path will
  // auto-focus the "On deck this week" bucket when it sees an active
  // syllabus context.
  const startSessionHref = `/student/mastery-path?course=${encodeURIComponent(courseId)}`;

  return (
    <section
      aria-labelledby="week-mastery-heading"
      className="rounded-xl border-2 border-primary/30 bg-gradient-to-br from-primary/[0.06] to-background p-5 shadow-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h3 id="week-mastery-heading" className="text-base font-semibold leading-tight">
              Your mastery this week
            </h3>
            {weekTitle && (
              <p className="text-xs text-muted-foreground mt-0.5">
                Week {weekNumber} · {weekTitle}
              </p>
            )}
          </div>
        </div>
      </div>

      {allCaughtUp || (hasAnyData && topWeak.length === 0) ? (
        <div className="mt-4 rounded-lg border border-success/30 bg-success/5 p-4">
          <div className="flex items-center gap-2 text-success">
            <TrendingUp className="h-4 w-4" />
            <p className="text-sm font-medium">
              You&apos;re solid on everything this week.
            </p>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Use the time to reinforce earlier concepts or preview next week.
          </p>
          <Button asChild size="sm" variant="outline" className="mt-3">
            <Link href={startSessionHref}>
              Open Mastery Path
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      ) : !hasAnyData ? (
        <EmptyState
          icon={Sparkles}
          title="No mastery data yet"
          description="Take an assessment to see your per-week mastery here."
          compact
          className="mt-4"
        />
      ) : (
        <>
          <div className="mt-4 space-y-3">
            {topWeak.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground/70">
                  Weak spots — target these first
                </p>
                <div className="space-y-2.5">
                  {topWeak.map((c) => (
                    <RowConcept key={c.conceptId} score={c} />
                  ))}
                </div>
              </div>
            )}

            {emerging.length > 0 && (
              <div className="border-t border-border/50 pt-3">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground/70">
                  Building — keep the momentum
                </p>
                <div className="space-y-2.5">
                  {emerging.map((c) => (
                    <RowConcept key={c.conceptId} score={c} />
                  ))}
                </div>
              </div>
            )}
          </div>

          <Button asChild size="lg" className="mt-5 w-full">
            <Link href={startSessionHref}>
              <Zap className="mr-1.5 h-4 w-4" />
              Start this week&rsquo;s focus session
              <ArrowRight className="ml-1.5 h-4 w-4" />
            </Link>
          </Button>
          {topWeak.length > 0 && (
            <p className="mt-2 text-center text-[11px] text-muted-foreground">
              Averaging {formatScore(
                topWeak.reduce((s, c) => s + c.score, 0) / topWeak.length
              )}{" "}
              across your weak spots — let&rsquo;s move the needle.
            </p>
          )}
        </>
      )}
    </section>
  );
}
