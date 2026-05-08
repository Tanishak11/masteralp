"use client";

import { cn } from "@/lib/utils";

/**
 * UX Wave 3 — IRT difficulty track.
 *
 * Renders the per-question difficulty (b-parameter) of every item the
 * adaptive engine has served as a tiny dot row, with a horizontal line
 * showing the running ability estimate. Reads as a literal visualization
 * of "Atlas tunes the difficulty as you go".
 */

export type DifficultyPoint = {
  /** Item index (1-based for display). */
  index: number;
  /** IRT difficulty (b-parameter). Typically clamped to roughly [-3, 3]. */
  difficulty: number;
  /** Whether the student answered this item correctly. */
  correct: boolean;
};

type Props = {
  items: DifficultyPoint[];
  /** Current ability estimate (theta). */
  ability: number;
  className?: string;
};

const DIFFICULTY_RANGE = 3.5;

export function DifficultyTrack({ items, ability, className }: Props) {
  const W = 320;
  const H = 64;
  // Map difficulty to vertical Y; top = harder.
  const y = (b: number) => {
    const clamped = Math.max(-DIFFICULTY_RANGE, Math.min(DIFFICULTY_RANGE, b));
    const t = (clamped + DIFFICULTY_RANGE) / (2 * DIFFICULTY_RANGE);
    return H - 8 - (1 - t) * (H - 16);
  };
  const points = items.map((p, i) => ({
    ...p,
    x: items.length === 1
      ? W / 2
      : 16 + (i / (items.length - 1)) * (W - 32),
    y: y(p.difficulty),
  }));
  const abilityY = y(ability);

  return (
    <section
      aria-labelledby="difficulty-track-label"
      className={cn(
        "rounded-card border border-border bg-card p-5 shadow-depth-1 space-y-3",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p
          id="difficulty-track-label"
          className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted"
        >
          Difficulty trajectory
        </p>
        <p className="text-[12px] font-mono tabular-nums text-ink-muted">
          θ <span className="font-bold text-ink-strong">{ability.toFixed(2)}</span>
        </p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-16 w-full" aria-hidden>
        <defs>
          <linearGradient id="atrack-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent-thinking)" stopOpacity="0.3" />
            <stop offset="100%" stopColor="var(--accent-thinking)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* Ability baseline */}
        <line
          x1="8"
          x2={W - 8}
          y1={abilityY}
          y2={abilityY}
          stroke="var(--accent-thinking)"
          strokeWidth="1.5"
          strokeDasharray="4 4"
          opacity="0.7"
        />
        {/* Per-item dots */}
        {points.map((p) => (
          <g key={p.index}>
            <circle
              cx={p.x}
              cy={p.y}
              r="4.5"
              fill={p.correct ? "var(--accent-progress)" : "var(--state-danger)"}
              opacity="0.95"
            />
            <circle
              cx={p.x}
              cy={p.y}
              r="7"
              fill="none"
              stroke={p.correct ? "var(--accent-progress)" : "var(--state-danger)"}
              strokeOpacity="0.25"
              strokeWidth="1.5"
            />
          </g>
        ))}
      </svg>
      <div className="flex items-center gap-3 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-progress" />
          correct
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-destructive" />
          incorrect
        </span>
        <span className="ml-auto">{items.length} item{items.length === 1 ? "" : "s"} served</span>
      </div>
    </section>
  );
}
