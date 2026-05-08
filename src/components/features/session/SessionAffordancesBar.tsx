"use client";

import { MoodBar } from "./MoodBar";
import { FocusToggle } from "./FocusToggle";
import { IThinkIGotItButton } from "./IThinkIGotItButton";

/**
 * UX Wave 2 — affordances bar mounted between SessionTopBar and the
 * phase content.
 *
 * Hosts MoodBar + Focus toggle + "I think I got it" button. Keeps the
 * affordances in one calm strip above the question card so they don't
 * compete with the answer area for attention.
 *
 * The bar is hidden during LEARN / TEACH / REFLECTION / COMPLETE phases
 * (which don't have an early-advance affordance) so the affordances
 * don't surface where they don't apply.
 */

const ADVANCEABLE_PHASES = new Set([
  "QUICK_CHECK",
  "PRACTICE",
  "REPAIR",
  "MASTERY_CHECK",
  "WARMUP",
  "GUIDED_PRACTICE",
  "MIXED_CHALLENGE",
  "BOSS_CHECK",
  "RESCUE",
]);

type Props = {
  sessionId: string;
  currentPhase: string;
};

export function SessionAffordancesBar({ sessionId, currentPhase }: Props) {
  const showAdvance = ADVANCEABLE_PHASES.has(currentPhase);
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-3 sm:px-6 hide-in-focus">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <MoodBar coachMode="focused" />
        <div className="flex items-center gap-2">
          {showAdvance && (
            <IThinkIGotItButton sessionId={sessionId} />
          )}
          <FocusToggle />
        </div>
      </div>
    </div>
  );
}
