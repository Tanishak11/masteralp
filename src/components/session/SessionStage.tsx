import type { JourneyBlock } from "@/lib/types/path";

import { BlockTitle } from "./BlockTitle";
import { JourneyStrip } from "./JourneyStrip";

/**
 * SessionStage — the full-bleed shell for any session phase.
 *
 * Plan §4 visual rules:
 * - Full-bleed. No nav. No course header. No streak ticker.
 *   Just the question (or warmup, mood picker, recap, etc.) and the
 *   journey strip.
 * - Block title in the top corner (small caps, low opacity).
 * - Progress strip at the bottom — wider segments per block, not dots.
 *
 * This component owns *only* the chrome (block title, journey strip,
 * full-bleed background). Children render into the centered content
 * area. The per-question Pedagogue ribbon, hint progression, and
 * Analysis Card all live inside `children` for the question phase.
 *
 * Server component. Parent owns the journey + currentIndex state.
 */
export function SessionStage({
  blocks,
  currentBlockIndex,
  questionsAnsweredInCurrentBlock,
  topRight,
  children,
}: {
  blocks: JourneyBlock[];
  currentBlockIndex: number;
  questionsAnsweredInCurrentBlock: number;
  /** Optional top-right slot — typically the materials reference button (📖)
   *  or a session-close X. */
  topRight?: React.ReactNode;
  children: React.ReactNode;
}) {
  const currentBlock = blocks[currentBlockIndex];
  return (
    <div
      className="
        fixed inset-0 z-20 flex h-screen flex-col
        bg-[var(--surface-canvas,white)]
      "
      data-block={currentBlock?.kind ?? "unknown"}
    >
      {/* Top chrome — block title (corner) + optional top-right slot. */}
      <header className="flex items-start justify-between px-6 py-5 sm:px-10">
        {currentBlock ? <BlockTitle kind={currentBlock.kind} /> : <span />}
        {topRight ?? <span />}
      </header>

      {/* Centered content area. The question prompt or whatever phase
          is active renders here. Generous max-width and padding so
          long questions stay readable. */}
      <main className="flex flex-1 items-center justify-center overflow-y-auto px-6 sm:px-10">
        <div className="mx-auto w-full max-w-2xl py-8">{children}</div>
      </main>

      {/* Bottom — journey strip. */}
      <footer className="px-6 pb-6 sm:px-10">
        <div className="mx-auto w-full max-w-2xl">
          <JourneyStrip
            blocks={blocks}
            currentIndex={currentBlockIndex}
            questionsAnsweredInCurrentBlock={questionsAnsweredInCurrentBlock}
          />
        </div>
      </footer>
    </div>
  );
}
