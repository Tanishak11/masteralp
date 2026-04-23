"use client";

import { cn } from "@/lib/utils";

/**
 * Sparkline — tiny 7-bar activity chart (pure SVG, no dep).
 *
 * Each bar represents a day. The current-day bar is highlighted primary;
 * others use muted. Used on Overview's "This Week" card and Analytics.
 */
export interface SparklineBarsProps {
  /** 7 entries: value 0..1 (ratio) + label. */
  data: { label: string; value: number; isToday?: boolean }[];
  /** Fixed height (px) of the bar area. Default 56. */
  height?: number;
  /** Show day-letter labels below. */
  showLabels?: boolean;
  className?: string;
}

export function SparklineBars({
  data,
  height = 56,
  showLabels = true,
  className,
}: SparklineBarsProps) {
  const max = Math.max(0.01, ...data.map((d) => d.value));
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div
        className="flex items-end justify-between gap-1.5"
        style={{ height }}
        role="img"
        aria-label="Weekly activity"
      >
        {data.map((d, i) => {
          const h = Math.max(4, (d.value / max) * height);
          return (
            <div
              key={i}
              className={cn(
                "flex-1 rounded-t-[3px] transition-all duration-500",
                d.isToday
                  ? "bg-primary"
                  : d.value > 0
                    ? "bg-primary/30"
                    : "bg-muted"
              )}
              style={{ height: `${h}px` }}
              title={`${d.label}: ${Math.round(d.value * 100)}%`}
            />
          );
        })}
      </div>
      {showLabels && (
        <div className="flex items-center justify-between gap-1.5">
          {data.map((d, i) => (
            <span
              key={i}
              className={cn(
                "flex-1 text-center text-[10px] font-medium tabular-nums",
                d.isToday ? "text-primary" : "text-muted-foreground"
              )}
            >
              {d.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * LineSparkline — 7-point line chart (for Analytics study-time trend).
 * Uses a smooth path with area fill; zero dependencies.
 */
export interface LineSparklineProps {
  data: number[];
  height?: number;
  className?: string;
}

export function LineSparkline({ data, height = 64, className }: LineSparklineProps) {
  if (data.length === 0) return null;
  const w = 200; // virtual viewport width; scales via SVG
  const max = Math.max(0.0001, ...data);
  const step = w / Math.max(1, data.length - 1);
  const points = data.map((v, i) => {
    const x = i * step;
    const y = height - (v / max) * (height - 4) - 2;
    return [x, y] as const;
  });
  const path = points
    .map(([x, y], i) => (i === 0 ? `M ${x} ${y}` : `L ${x} ${y}`))
    .join(" ");
  const area = `${path} L ${w} ${height} L 0 ${height} Z`;

  return (
    <svg
      viewBox={`0 0 ${w} ${height}`}
      preserveAspectRatio="none"
      className={cn("w-full", className)}
      style={{ height }}
      role="img"
      aria-label="Weekly activity trend"
    >
      <defs>
        <linearGradient id="spark-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.25" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#spark-grad)" className="text-primary" />
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-primary"
      />
      {points.map(([x, y], i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          r={2.5}
          className="fill-primary"
        />
      ))}
    </svg>
  );
}
