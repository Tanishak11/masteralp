/**
 * AtlasQuickActions — the chip row of the 6 Tutor verbs.
 *
 * Plan §3 + §6 — the "Ask" command palette has 6 quick-pick chips:
 *   Explain this · I'm lost · Quiz me · Help with HW · Cram for exam · Build a study guide
 *
 * Each chip is a one-tap shortcut that pre-fills the chat composer
 * with the canonical opening question for that tutor mode. Auto-routing
 * (a Haiku-class classifier picking the right tutor when the student
 * types freely) lives in P5e; for now the chips are deterministic.
 *
 * Server component, behavior delegated to the parent through `onPick`.
 */

export type QuickActionKey =
  | "explain"
  | "lost"
  | "quiz"
  | "homework"
  | "cram"
  | "guide";

const ACTIONS: { key: QuickActionKey; label: string; preset: string }[] = [
  { key: "explain", label: "Explain this", preset: "Explain this concept like I'm new to it." },
  { key: "lost", label: "I'm lost", preset: "I'm lost — can you help me find a way in?" },
  { key: "quiz", label: "Quiz me", preset: "Quiz me on what we just covered." },
  { key: "homework", label: "Help with HW", preset: "Walk me through this homework problem." },
  { key: "cram", label: "Cram for exam", preset: "Help me cram for the next exam." },
  { key: "guide", label: "Build a study guide", preset: "Build me a study guide for this material." },
];

export function AtlasQuickActions({
  onPick,
}: {
  onPick: (key: QuickActionKey, preset: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {ACTIONS.map(({ key, label, preset }) => (
        <button
          key={key}
          type="button"
          onClick={() => onPick(key, preset)}
          className="
            rounded-full border border-border bg-muted/30 px-3 py-1
            text-[12px] text-muted-foreground
            transition-colors duration-150
            hover:border-foreground/30 hover:text-foreground
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring
          "
        >
          {label}
        </button>
      ))}
    </div>
  );
}
