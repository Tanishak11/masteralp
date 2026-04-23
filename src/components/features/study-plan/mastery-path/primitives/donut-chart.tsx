"use client";

import { cn } from "@/lib/utils";

export interface DonutSlice {
  label: string;
  value: number;
  /** Tailwind text-color for the arc (e.g. "text-primary"). */
  colorClass: string;
}

export interface DonutChartProps {
  slices: DonutSlice[];
  size?: number;
  stroke?: number;
  centerLabel?: React.ReactNode;
  centerCaption?: React.ReactNode;
  className?: string;
}

/**
 * DonutChart — SVG donut with N slices rendered as arc segments.
 * Zero dependency. Used on Analytics for "Time Distribution".
 */
export function DonutChart({
  slices,
  size = 140,
  stroke = 16,
  centerLabel,
  centerCaption,
  className,
}: DonutChartProps) {
  const total = Math.max(0.0001, slices.reduce((s, x) => s + Math.max(0, x.value), 0));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  // Precompute dash + offset per slice so render is a pure map.
  const arcs = slices.map((s, i) => {
    const share = Math.max(0, s.value) / total;
    const dash = circumference * share;
    const gap = circumference - dash;
    const offset = slices.slice(0, i).reduce((acc, prev) => acc + (Math.max(0, prev.value) / total) * circumference, 0);
    return { dash, gap, offset, colorClass: s.colorClass };
  });

  return (
    <div
      className={cn("relative inline-flex items-center justify-center", className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label="Distribution chart"
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="text-muted/50 stroke-current"
        />
        {arcs.map((a, i) => (
          <circle
            key={i}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="butt"
            strokeDasharray={`${a.dash} ${a.gap}`}
            strokeDashoffset={-a.offset}
            className={cn("stroke-current transition-all duration-700", a.colorClass)}
          />
        ))}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {centerLabel && (
          <span className="text-lg font-semibold tabular-nums leading-none text-foreground">
            {centerLabel}
          </span>
        )}
        {centerCaption && (
          <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            {centerCaption}
          </span>
        )}
      </div>
    </div>
  );
}

export interface DonutLegendProps {
  slices: DonutSlice[];
  unit?: string;
  className?: string;
}

export function DonutLegend({ slices, unit = "%", className }: DonutLegendProps) {
  const total = Math.max(0.0001, slices.reduce((s, x) => s + Math.max(0, x.value), 0));
  return (
    <ul className={cn("space-y-1.5", className)}>
      {slices.map((s, i) => {
        const pct = Math.round((Math.max(0, s.value) / total) * 100);
        return (
          <li key={i} className="flex items-center gap-2 text-xs">
            <span className={cn("h-2 w-2 rounded-full bg-current", s.colorClass)} />
            <span className="flex-1 truncate text-muted-foreground">{s.label}</span>
            <span className="font-semibold tabular-nums text-foreground">
              {pct}
              {unit}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
