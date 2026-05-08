"use client";

import { useState } from "react";
import { Wind, Target, Flame } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * UX Wave 2 — 3-state encouragement strip the Coach agent picks.
 *
 * Tone affects ambient color + mascot accessory + micro-copy. The user
 * can override by clicking another mode; the override is per-session
 * (held in component state). The Coach can still update via the
 * `coachMode` prop — but an explicit user override sticks until
 * the session ends.
 */

export type MoodMode = "calm" | "focused" | "push";

type Props = {
  /** Coach's current preferred tone — informs the default state. */
  coachMode?: MoodMode;
  /** Called whenever the user explicitly switches modes. */
  onChange?: (next: MoodMode) => void;
};

const MOODS: Array<{
  value: MoodMode;
  label: string;
  icon: typeof Wind;
  blurb: string;
  tint: string;
  ring: string;
}> = [
  {
    value: "calm",
    label: "Calm",
    icon: Wind,
    blurb: "Take it slow",
    tint: "bg-thinking-soft text-thinking",
    ring: "ring-thinking/40",
  },
  {
    value: "focused",
    label: "Focused",
    icon: Target,
    blurb: "Steady",
    tint: "bg-progress-soft text-progress-deep",
    ring: "ring-progress/40",
  },
  {
    value: "push",
    label: "Push",
    icon: Flame,
    blurb: "Crank it up",
    tint: "bg-momentum-soft text-momentum-deep",
    ring: "ring-momentum/40",
  },
];

export function MoodBar({ coachMode = "focused", onChange }: Props) {
  const [active, setActive] = useState<MoodMode>(coachMode);
  function pick(next: MoodMode) {
    setActive(next);
    onChange?.(next);
  }
  return (
    <div
      role="radiogroup"
      aria-label="Session mood"
      className="inline-flex items-center gap-1 rounded-pill border border-border bg-card p-0.5 shadow-depth-1"
    >
      {MOODS.map((m) => {
        const isActive = m.value === active;
        return (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={isActive}
            onClick={() => pick(m.value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-[12px] font-semibold transition-all ease-snap",
              isActive ? `${m.tint} ring-2 ${m.ring}` : "text-ink-muted hover:bg-muted/40",
            )}
            title={m.blurb}
          >
            <m.icon className="h-3.5 w-3.5" strokeWidth={isActive ? 2.4 : 2} />
            <span>{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}
