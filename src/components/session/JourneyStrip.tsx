import type { JourneyBlock } from "@/lib/types/path";

/**
 * JourneyStrip — bottom progress bar for the session.
 *
 * Plan §4: "The progress strip at the bottom shows blocks as wider
 * segments (not individual question dots) — it's clear we're in the
 * second of three blocks, not 'question 5 of 12.'"
 *
 * Implementation:
 * - One segment per *doing* block (anchor / review / stretch). The
 *   teach-back, rest, and reflection breakpoints get their own slimmer
 *   segments interleaved so the student can see them coming.
 * - Active block fills with the momentum accent. Completed blocks
 *   stay filled at half opacity. Future blocks are 12% opacity.
 * - Tabular numerals on the per-block question progress (e.g. "2/3").
 *
 * Server component (presentational). Parent owns `currentIndex`.
 */

const BREAKPOINT_KINDS: ReadonlyArray<JourneyBlock["kind"]> = [
  "teach_back",
  "rest",
  "reflection",
];

export function JourneyStrip({
  blocks,
  currentIndex,
  questionsAnsweredInCurrentBlock,
}: {
  blocks: JourneyBlock[];
  /** Index into `blocks` of the currently active block. */
  currentIndex: number;
  /** How many questions the student has answered in the current block. */
  questionsAnsweredInCurrentBlock: number;
}) {
  return (
    <div
      className="flex w-full flex-col gap-1.5"
      role="progressbar"
      aria-label="Session progress"
    >
      <div className="flex w-full items-stretch gap-[3px]">
        {blocks.map((block, i) => {
          const isCurrent = i === currentIndex;
          const isPast = i < currentIndex;
          const isBreakpoint = BREAKPOINT_KINDS.includes(block.kind);
          const grow = isBreakpoint ? 0.4 : 1;
          const opacity = isCurrent ? 1 : isPast ? 0.5 : 0.12;
          const fillPct =
            isCurrent && block.questionCount > 0
              ? Math.min(
                  100,
                  (questionsAnsweredInCurrentBlock / block.questionCount) * 100,
                )
              : isPast
                ? 100
                : 0;
          return (
            <div
              key={`${block.kind}-${i}`}
              className="h-1.5 overflow-hidden rounded-full bg-muted"
              style={{ flex: `${grow} 1 0`, opacity }}
              aria-label={`${block.intentLabel}${isCurrent ? " (current)" : ""}`}
            >
              <div
                className="h-full bg-[var(--accent-momentum,#FF9600)] transition-[width] duration-300"
                style={{ width: `${fillPct}%` }}
              />
            </div>
          );
        })}
      </div>
      {/* Per-block tiny status line. Tabular for the count. */}
      <div className="flex w-full justify-between text-[10px] uppercase tracking-[0.14em] text-muted-foreground/70">
        <span>{blocks[currentIndex]?.intentLabel ?? ""}</span>
        {blocks[currentIndex] &&
        blocks[currentIndex]!.questionCount > 0 ? (
          <span className="tabular-nums">
            {questionsAnsweredInCurrentBlock}/
            {blocks[currentIndex]!.questionCount}
          </span>
        ) : null}
      </div>
    </div>
  );
}
