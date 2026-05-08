import type { PredictiveCurve } from "@/lib/types/path";

/**
 * PredictiveSparkline — the projected mastery curve for the chosen action.
 *
 * Plan §7.5.2: "if you do this 3 times this week, your chain rule mastery
 * rises from 0.42 → 0.71 by Friday." Rendered as a tiny inline sparkline
 * inside the Reasoning Drawer.
 *
 * Visual rules (plan §6 + §8):
 * - Pure SVG, no chart lib.
 * - One line, accent color, 2px stroke.
 * - Y-axis is mastery 0–1, never labeled (the numbers are noise here —
 *   the *shape* is the message).
 * - X-axis is day offset 0..N, never labeled.
 * - Two grace dots: today (current) + horizon end (projected).
 * - Width responsive (100%); height fixed at 56px.
 *
 * Server component, no interactivity.
 */
export function PredictiveSparkline({
  curve,
  ariaLabel,
}: {
  curve: PredictiveCurve;
  ariaLabel?: string;
}) {
  const W = 280;
  const H = 56;
  const PAD_X = 4;
  const PAD_Y = 6;

  const points = curve.points;
  if (points.length < 2) return null;

  const xs = (i: number) =>
    PAD_X + (i / (points.length - 1)) * (W - PAD_X * 2);
  const ys = (m: number) => {
    // Invert Y so higher mastery = visually higher.
    const clamped = Math.max(0, Math.min(1, m));
    return H - PAD_Y - clamped * (H - PAD_Y * 2);
  };

  // Path string: M x0 y0 L x1 y1 L x2 y2 ...
  const d = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xs(i).toFixed(1)} ${ys(p.mastery).toFixed(1)}`)
    .join(" ");

  const startX = xs(0);
  const startY = ys(curve.current);
  const endX = xs(points.length - 1);
  const endY = ys(curve.projected);

  const deltaPct = Math.round((curve.projected - curve.current) * 100);
  const fromPct = Math.round(curve.current * 100);
  const toPct = Math.round(curve.projected * 100);
  const dirSymbol = deltaPct === 0 ? "→" : deltaPct > 0 ? "↗" : "↘";

  return (
    <div className="flex flex-col gap-1.5">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height={H}
        role="img"
        aria-label={
          ariaLabel ??
          `Projected mastery from ${fromPct} percent today to ${toPct} percent in ${curve.horizonDays} days`
        }
        className="text-[var(--accent-momentum)]"
      >
        {/* Subtle baseline at y=current — a "where you are" anchor. */}
        <line
          x1={PAD_X}
          y1={startY}
          x2={W - PAD_X}
          y2={startY}
          stroke="currentColor"
          strokeOpacity={0.12}
          strokeDasharray="3 4"
        />
        {/* The curve. */}
        <path
          d={d}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Today marker (smaller, hollow). */}
        <circle
          cx={startX}
          cy={startY}
          r={3.2}
          fill="var(--background)"
          stroke="currentColor"
          strokeWidth={1.5}
        />
        {/* Horizon marker (filled). */}
        <circle cx={endX} cy={endY} r={3.6} fill="currentColor" />
      </svg>
      <p className="text-xs tabular-nums text-muted-foreground">
        From {fromPct}% today {dirSymbol} {toPct}% in {curve.horizonDays} days
      </p>
    </div>
  );
}
