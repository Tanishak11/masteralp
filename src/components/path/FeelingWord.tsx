import type { FeelingWord as FeelingWordType } from "@/lib/types/path";

/**
 * FeelingWord — Coach's one-word read on the student.
 *
 * Per plan §3: "a single greyed word at the end of the action line:
 * ready · stretching · warming up · rested · stretched · focused."
 * Removable via /coach > preferences (P22).
 *
 * Visually demoted: smaller, low opacity, italic. Reads as an adverb
 * trailing the action sentence rather than competing with it.
 */
export function FeelingWord({ word }: { word: FeelingWordType }) {
  return (
    <span
      className="
        ml-1 align-baseline
        text-[18px] font-normal italic tracking-normal
        text-muted-foreground/70
      "
      aria-label={`Atlas reads you as ${word}`}
    >
      {word}
    </span>
  );
}
