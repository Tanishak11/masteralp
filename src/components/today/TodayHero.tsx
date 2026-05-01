"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Sparkles, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { WhyThisSheet, type WhyThisData } from "./WhyThisSheet";

/**
 * UX Wave 1 — Today hero card.
 *
 * Tier 1 of §17.3: a single decision presented unambiguously. Big title,
 * a one-line "why" pulled from the planner's `bestNextAction.why.summary`,
 * three CTAs (Start session →, Why this?, Skip). A subtle one-cycle pulse
 * draws attention on first paint, then settles.
 *
 * The "Why this?" CTA opens a sheet that streams the full reasoning + the
 * evidence breakdown (assessment / material / mastery / deadline / memory).
 */

export type TodayHeroProps = {
  studentName: string | undefined;
  courseName: string;
  /** Greeting "morning"/"afternoon"/"evening" — caller resolves from tz. */
  greeting?: string;
  /** projectedGrade.label — "On track"/"At risk"/"Off track". */
  projectedLabel?: string;
  /** projectedGrade.score, 0..100. */
  projectedScore?: number;
  /** bestNextAction.title. */
  actionTitle: string;
  /** bestNextAction.why.summary — streamed in the hero subtitle. */
  whySummary: string;
  /** Estimated minutes. */
  minutes?: number;
  /** URL to start the session (or mission / review). */
  startHref: string;
  /** Source of the plan: "fresh"/"cached"/etc. — small chip in the corner. */
  planSource?: string;
  /** Full evidence + streaming source for the Why-this sheet. */
  why: WhyThisData;
};

export function TodayHero({
  studentName,
  courseName,
  greeting,
  projectedLabel,
  projectedScore,
  actionTitle,
  whySummary,
  minutes,
  startHref,
  planSource,
  why,
}: TodayHeroProps) {
  const [whyOpen, setWhyOpen] = useState(false);
  const greetingPhrase =
    greeting ?? hourGreeting(new Date().getHours());

  return (
    <>
      <section
        aria-labelledby="today-hero-title"
        className={cn(
          "relative overflow-hidden rounded-pebble border border-border bg-card",
          "p-6 sm:p-8 shadow-depth-2 animate-in-spring",
        )}
      >
        {/* Warm radial background */}
        <div
          aria-hidden
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(circle at 100% 0%, color-mix(in oklab, var(--accent-momentum) 12%, transparent) 0%, transparent 55%), radial-gradient(circle at 0% 100%, color-mix(in oklab, var(--accent-progress) 10%, transparent) 0%, transparent 50%)",
          }}
        />

        <div className="relative flex flex-col-reverse gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
              <span className="text-momentum-deep">Hi {studentName ?? "friend"}</span>
              <span className="mx-1.5 text-ink-subtle">·</span>
              {greetingPhrase}
            </p>
            <p className="mt-1 text-sm font-medium text-ink-muted">
              {courseName}
              {projectedLabel && (
                <>
                  <span className="mx-1.5 text-ink-subtle">·</span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-pill px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider",
                      projectedLabel === "On track" && "bg-progress-soft text-progress-deep",
                      projectedLabel === "At risk" && "bg-momentum-soft text-momentum-deep",
                      projectedLabel === "Off track" && "bg-destructive/10 text-destructive",
                    )}
                  >
                    {projectedLabel}
                    {typeof projectedScore === "number" && (
                      <span className="font-mono">{projectedScore.toFixed(0)}</span>
                    )}
                  </span>
                </>
              )}
            </p>

            <h1 id="today-hero-title" className="mt-5 text-3xl sm:text-4xl font-bold tracking-tight text-ink-strong">
              Your move
              {typeof minutes === "number" && (
                <span className="ml-2 text-base font-medium text-ink-muted">
                  ~{minutes} min
                </span>
              )}
            </h1>
            <p className="mt-2 text-2xl sm:text-3xl font-bold text-progress-deep tracking-tight">
              {actionTitle}
            </p>
            <p className="mt-3 max-w-prose text-base leading-relaxed text-ink">
              {whySummary}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Button
                asChild
                size="lg"
                className={cn(
                  "rounded-pill px-6 py-6 gap-2 font-bold text-base",
                  "brand-gradient text-white border-0 shadow-depth-2 glow-momentum",
                  "animate-pulse-subtle",
                )}
              >
                <Link href={startHref} prefetch={false}>
                  Start session <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>

              <Button
                type="button"
                variant="outline"
                size="lg"
                className="rounded-pill px-5 py-6 gap-2 font-semibold border-border hover:bg-muted/50"
                onClick={() => setWhyOpen(true)}
              >
                <Sparkles className="h-4 w-4 text-thinking" />
                Why this?
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="lg"
                className="rounded-pill px-4 py-6 text-ink-muted hover:text-foreground"
                disabled
                title="Tactician alternatives ship in W2"
              >
                Skip
              </Button>
            </div>

            {planSource && planSource !== "fresh" && (
              <p className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-subtle">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-ink-subtle" />
                Plan {planSource === "cached" ? "from earlier today" : `(${planSource})`}
              </p>
            )}
          </div>

          <div className="flex sm:flex-col items-center sm:items-end gap-3 sm:gap-2 sm:pl-6">
            <AtlasMascot pose="encouraging" size={120} accessory="pointer" animate />
            <Link
              href={startHref}
              prefetch={false}
              className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-momentum-deep hover:text-momentum"
            >
              Let's go <ChevronRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </section>

      <WhyThisSheet
        open={whyOpen}
        onOpenChange={setWhyOpen}
        actionTitle={actionTitle}
        why={why}
      />
    </>
  );
}

function hourGreeting(hour: number): string {
  if (hour < 5) return "still up";
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  if (hour < 21) return "evening";
  return "night";
}
