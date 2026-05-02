import type { AmbientSurface } from "@/lib/types/path";

/**
 * StreakTicker — the subtle top-right consistency cue.
 *
 * Renders as an unassuming pill: the ◷ glyph + the streak number. We
 * resist any temptation to use it as a nudge driver — it shows present
 * state without judgment (plan §3, §14.3 anti-metrics).
 *
 * - Active streak: full opacity, momentum accent.
 * - Broken-today (current > 0 but no activity yet today): half opacity,
 *   the same number is shown so the user knows what's at stake.
 * - Paused (re-engagement Pillar 10): dimmed further, "paused" label.
 * - Zero: hidden — we never shame day-zero.
 */
export function StreakTicker({ streak }: { streak: AmbientSurface["streak"] }) {
  if (streak.current === 0 && streak.state !== "paused") return null;

  const stateLabel =
    streak.state === "paused"
      ? "paused"
      : streak.state === "broken_today"
        ? "today is the moment"
        : "day streak";

  const opacityClass =
    streak.state === "active"
      ? ""
      : streak.state === "broken_today"
        ? "opacity-60"
        : "opacity-40";

  return (
    <div
      className={`flex items-center gap-1.5 text-sm tabular-nums text-muted-foreground ${opacityClass}`}
      aria-label={`Streak: ${streak.current} ${stateLabel}`}
    >
      <span aria-hidden="true">◷</span>
      <span>
        <span className="font-medium text-foreground">{streak.current}</span>{" "}
        {stateLabel}
      </span>
    </div>
  );
}
