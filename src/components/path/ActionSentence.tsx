import type { HeroAction, FeelingWord as FeelingWordType } from "@/lib/types/path";

import { FeelingWord } from "./FeelingWord";

/**
 * ActionSentence — the hero copy of the Path page.
 *
 * Magazine-grade typography (Path 100× plan §6 + §8.2):
 * - `--type-hero` (32px), 500 weight, tight tracking (-0.025em).
 * - Two lines max; balanced wrapping (`text-balance`).
 * - Trailing FeelingWord (single greyed adverb) on the same baseline,
 *   visually demoted via opacity + smaller size.
 *
 * Server component — pure presentation.
 */
export function ActionSentence({
  action,
  feeling,
}: {
  action: HeroAction;
  feeling: FeelingWordType | null;
}) {
  return (
    <h1
      className="
        text-balance text-[32px] font-medium leading-[1.2] tracking-[-0.025em]
        text-foreground sm:text-[var(--type-hero)]
      "
    >
      {action.actionText}
      {feeling ? (
        <>
          {" "}
          <FeelingWord word={feeling} />
        </>
      ) : null}
    </h1>
  );
}
