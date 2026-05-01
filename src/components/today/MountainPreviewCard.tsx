import Link from "next/link";
import { ChevronRight, Mountain } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * UX Wave 1 — micro-mountain preview that lives at the bottom of Today.
 *
 * Pulls the planner's `mountainNodes` (max 25) and renders a tiny SVG
 * sparkline that traces from the lowest-mastery node up to the highest,
 * with the "today" node highlighted by a halo. Replaced in W7 by the
 * full 3D mountain scene; this is the static placeholder.
 */

export type MountainNode = {
  id: string;
  name: string;
  mastery: number;
  isToday: boolean;
  isMastered: boolean;
};

type Props = {
  nodes: MountainNode[];
  pathHref: string;
};

export function MountainPreviewCard({ nodes, pathHref }: Props) {
  const ordered = [...nodes]
    .slice(0, 25)
    .sort((a, b) => a.mastery - b.mastery);
  const todayNode = ordered.find((n) => n.isToday);
  const masteredCount = ordered.filter((n) => n.isMastered).length;

  // Map nodes to (x, y) along a smooth-ish ascending curve.
  const W = 320;
  const H = 100;
  const points = ordered.map((n, i) => {
    const x = (i / Math.max(1, ordered.length - 1)) * (W - 24) + 12;
    // Mastery 0..100 → bottom..top. Add a tiny rise across the row so it
    // visually feels like a mountain even when masteries are uniform.
    const baseY = H - 12 - (n.mastery / 100) * (H - 28);
    const slope = (1 - i / Math.max(1, ordered.length - 1)) * 6;
    return { ...n, x, y: baseY - slope };
  });

  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const todayPoint = points.find((p) => p.isToday);

  return (
    <Link
      href={pathHref}
      className={cn(
        "group block rounded-pebble border border-border bg-card p-5 shadow-depth-1",
        "transition-shadow ease-snap hover:shadow-depth-3",
      )}
    >
      <div className="flex items-center gap-2 mb-3">
        <span className="flex h-7 w-7 items-center justify-center rounded-pill bg-progress-soft text-progress-deep">
          <Mountain className="h-3.5 w-3.5" strokeWidth={2} />
        </span>
        <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
          Today on the mountain
        </p>
        <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-ink-muted">
          <span className="font-mono text-ink-strong font-bold">{masteredCount}</span>
          <span>/</span>
          <span className="font-mono">{ordered.length}</span>
          <span>mastered</span>
          <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="h-24 w-full" aria-hidden>
        <defs>
          <linearGradient id="mountain-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent-progress)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--accent-progress)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* Filled area under the line */}
        <polygon
          points={`12,${H} ${polyline} ${W - 12},${H}`}
          fill="url(#mountain-fill)"
        />
        <polyline
          points={polyline}
          fill="none"
          stroke="var(--accent-progress-deep)"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {points.map((p) => (
          <circle
            key={p.id}
            cx={p.x}
            cy={p.y}
            r={p.isToday ? 4 : p.isMastered ? 3 : 2}
            fill={
              p.isMastered
                ? "var(--accent-summit)"
                : p.isToday
                  ? "var(--accent-momentum)"
                  : "var(--accent-progress-deep)"
            }
            opacity={p.isMastered || p.isToday ? 1 : 0.55}
          />
        ))}
        {todayPoint && (
          <circle
            cx={todayPoint.x}
            cy={todayPoint.y}
            r="9"
            fill="none"
            stroke="var(--accent-momentum)"
            strokeWidth="1.5"
            opacity="0.6"
          >
            <animate
              attributeName="r"
              values="6;14;6"
              dur="2.6s"
              repeatCount="indefinite"
            />
            <animate
              attributeName="opacity"
              values="0.7;0;0.7"
              dur="2.6s"
              repeatCount="indefinite"
            />
          </circle>
        )}
      </svg>

      {todayNode && (
        <p className="mt-3 text-xs text-ink-muted">
          You're on{" "}
          <span className="font-semibold text-momentum-deep">{todayNode.name}</span>
          {" — "}
          {todayNode.mastery.toFixed(0)}% mastered.
        </p>
      )}
    </Link>
  );
}
