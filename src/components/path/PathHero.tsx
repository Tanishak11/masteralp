import type { PathViewModel } from "@/lib/types/path";

import { ActionSentence } from "./ActionSentence";
import { StartButton } from "./StartButton";
import { StreakTicker } from "./StreakTicker";
import { TimeOfDayAccent } from "./TimeOfDayAccent";
import { WhyThisButton } from "./WhyThisButton";

/**
 * PathHero — the hero card of the Path page.
 *
 * Plan §3 — *the* surface that the system stakes its credibility on:
 *   "What should I do right now, and why?"
 *   One question. One screen. One answer.
 *
 * Composition (top → bottom):
 *   1. Streak ticker, top-right (subtle).
 *   2. Action sentence + feeling word (the headline).
 *   3. Body line — the *why* in two sentences (specific evidence + stakes).
 *   4. Primary "Start" CTA + secondary "Why this ›" affordance.
 *
 * Magazine layout — generous whitespace, single column, balanced text.
 * No icons, no badges, no progress bars, no chrome. Every pixel earns
 * its place.
 *
 * The hero copy is *already adaptive* — `vm.hero.copyMode` is set by
 * the intelligence layer based on time-of-day, recent activity, and
 * exam proximity. The Coach-rewritten variants (the actual word
 * choices) land in P3 follow-up; today the structure is in place.
 *
 * Server component. All interactivity is delegated to small leaf
 * client components (StartButton, WhyThisButton, TimeOfDayAccent).
 */
export function PathHero({
  vm,
  courseId,
}: {
  vm: PathViewModel;
  courseId: string;
}) {
  const { hero, feelingWord, ambient } = vm;

  return (
    <section
      aria-labelledby="path-hero-title"
      className="
        relative mx-auto flex min-h-[60vh] max-w-2xl flex-col
        justify-center gap-10 px-4 py-12 sm:py-20
      "
      data-copy-mode={hero.copyMode}
    >
      {/* Time-of-day accent shifts the --accent-momentum CSS variable
          on the document root once on mount. */}
      <TimeOfDayAccent />

      {/* Streak — top right, doesn't compete with the hero. */}
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
        <StreakTicker streak={ambient.streak} />
      </div>

      {/* Headline. */}
      <header className="space-y-6">
        {hero.anchor ? (
          <div className="space-y-1">
            <h2
              id="path-hero-title"
              className="
                text-xs font-medium uppercase tracking-[0.18em]
                text-muted-foreground
              "
            >
              {`${hero.anchor.whenLabel}'s ${lessonKindLabel(hero.anchor.lessonKind)}`}
            </h2>
            <p className="text-sm font-medium leading-snug text-foreground/80">
              {hero.anchor.lessonTitle}
            </p>
          </div>
        ) : (
          <h2
            id="path-hero-title"
            className="
              text-xs font-medium uppercase tracking-[0.18em]
              text-muted-foreground
            "
          >
            Right now
          </h2>
        )}
        <ActionSentence action={hero} feeling={feelingWord} />
      </header>

      {/* The why. */}
      <p
        className="
          max-w-xl text-balance text-base leading-relaxed
          text-muted-foreground sm:text-[var(--type-body-lg)]
        "
      >
        {hero.bodyText}
      </p>

      {/* Single primary CTA + Why this. */}
      <div className="flex items-center gap-6">
        <StartButton action={hero} courseId={courseId} />
        <WhyThisButton vm={vm} courseId={courseId} />
      </div>
    </section>
  );
}

function lessonKindLabel(kind?: string): string {
  switch (kind) {
    case "LECTURE":
      return "lecture";
    case "DISCUSSION":
      return "discussion";
    case "LAB":
      return "lab";
    case "RECITATION":
      return "recitation";
    case "EXAM":
      return "exam";
    case "REVIEW":
      return "review session";
    default:
      return "class";
  }
}
