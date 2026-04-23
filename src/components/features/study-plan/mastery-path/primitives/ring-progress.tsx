"use client";

import { cn } from "@/lib/utils";

/**
 * RingProgress — circular progress ring with a centered label.
 *
 * Used across Mastery Path tabs for Today's Focus completion, GPA proxy,
 * productivity score, etc. Zero external deps; animates stroke-dashoffset
 * via CSS transition so respects prefers-reduced-motion automatically.
 */
export interface RingProgressProps {
  /** 0..100 */
  value: number;
  /** Pixel diameter. Default 112. */
  size?: number;
  /** Ring stroke width. Default 10. */
  stroke?: number;
  /** Tailwind text-color class for the filled ring. Default text-primary. */
  trackClassName?: string;
  /** Label rendered at the center (e.g. "60%", "A-"). */
  label?: React.ReactNode;
  /** Smaller caption under the label. */
  caption?: React.ReactNode;
  className?: string;
}

export function RingProgress({
  value,
  size = 112,
  stroke = 10,
  trackClassName = "text-primary",
  label,
  caption,
  className,
}: RingProgressProps) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped / 100);

  return (
    <div
      className={cn("relative inline-flex items-center justify-center", className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={typeof label === "string" ? `${label}` : `${Math.round(clamped)} percent`}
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
          strokeWidth={stroke}
          fill="none"
          className="text-muted/60 stroke-current"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={cn("stroke-current transition-[stroke-dashoffset] duration-700 ease-out", trackClassName)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {label && (
          <span className="text-xl font-semibold tabular-nums leading-none text-foreground">
            {label}
          </span>
        )}
        {caption && (
          <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            {caption}
          </span>
        )}
      </div>
    </div>
  );
}
