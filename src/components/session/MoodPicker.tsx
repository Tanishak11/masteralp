"use client";

import { useHaptic } from "@/hooks/use-haptic";
import type { SessionMood } from "@/lib/types/path";

/**
 * MoodPicker — pre-session beat 2 (plan §4).
 *
 *      How are you arriving?
 *
 *      [   ☀ Calm   ]   [  ⚡ Ready  ]   [  ☁ Tired  ]
 *
 * "One tap sets Coach's tone and tunes Pedagogue's strategy ranking.
 * *Tired* → favor scaffolded examples + shorter chains + earlier rest
 * beats; *Ready* → favor mixed challenges and harder difficulty; *Calm*
 * → balanced. Persisted to `StudySession.metadata` for mood ↔ outcome
 * correlation."
 *
 * One tap commits — no submit button. Haptic on selection.
 */

const MOODS: { kind: SessionMood; glyph: string; label: string }[] = [
  { kind: "calm", glyph: "☀", label: "Calm" },
  { kind: "ready", glyph: "⚡", label: "Ready" },
  { kind: "tired", glyph: "☁", label: "Tired" },
];

export function MoodPicker({ onPick }: { onPick: (mood: SessionMood) => void }) {
  const haptic = useHaptic();

  function handlePick(m: SessionMood) {
    haptic("tap");
    onPick(m);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="space-y-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          Mood
        </p>
        <h1 className="text-balance text-[var(--type-hero,28px)] font-medium leading-tight tracking-tight">
          How are you arriving?
        </h1>
      </div>

      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        {MOODS.map(({ kind, glyph, label }) => (
          <button
            key={kind}
            type="button"
            onClick={() => handlePick(kind)}
            aria-label={`I'm arriving ${label.toLowerCase()}`}
            className="
              group flex min-h-[6rem] flex-col items-center justify-center
              gap-2 rounded-2xl border border-border
              bg-[var(--surface-elevated,white)] px-4 py-5
              transition-transform duration-150 ease-[var(--motion-snap)]
              hover:-translate-y-[1px] hover:border-foreground/30 hover:shadow-[var(--shadow-depth-2)]
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
            "
          >
            <span aria-hidden="true" className="text-3xl">
              {glyph}
            </span>
            <span className="text-sm font-medium text-foreground">
              {label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
