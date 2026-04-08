"use client";

import { cn } from "@/lib/utils";

interface ReadinessIndicatorProps {
  score: number;
  level: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const LEVEL_CONFIG: Record<string, { label: string; color: string; bg: string; ring: string }> = {
  NOT_STARTED: { label: "Not started", color: "text-zinc-500", bg: "bg-zinc-100 dark:bg-zinc-800", ring: "stroke-zinc-300 dark:stroke-zinc-600" },
  NEEDS_WORK: { label: "Needs work", color: "text-destructive", bg: "bg-destructive/10 dark:bg-red-950", ring: "stroke-red-500" },
  IMPROVING: { label: "Improving", color: "text-warning", bg: "bg-warning/10 dark:bg-amber-950", ring: "stroke-amber-500" },
  NEARLY_READY: { label: "Nearly ready", color: "text-info", bg: "bg-info/10 dark:bg-blue-950", ring: "stroke-blue-500" },
  RETAKE_READY: { label: "Retake ready", color: "text-success", bg: "bg-success/10 dark:bg-emerald-950", ring: "stroke-emerald-500" },
};

export function ReadinessIndicator({ score, level, size = "md", className }: ReadinessIndicatorProps) {
  const config = LEVEL_CONFIG[level] ?? LEVEL_CONFIG.NOT_STARTED;
  const dims = size === "lg" ? 96 : size === "md" ? 64 : 48;
  const strokeWidth = size === "lg" ? 6 : size === "md" ? 5 : 4;
  const radius = (dims - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;

  return (
    <div className={cn("flex flex-col items-center gap-1.5", className)}>
      <div className="relative" style={{ width: dims, height: dims }}>
        <svg width={dims} height={dims} className="-rotate-90">
          <circle
            cx={dims / 2}
            cy={dims / 2}
            r={radius}
            fill="none"
            className="stroke-zinc-100 dark:stroke-zinc-800"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={dims / 2}
            cy={dims / 2}
            r={radius}
            fill="none"
            className={config.ring}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ transition: "stroke-dashoffset 0.6s ease" }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className={cn(
            "font-bold",
            config.color,
            size === "lg" ? "text-xl" : size === "md" ? "text-sm" : "text-xs"
          )}>
            {Math.round(score)}%
          </span>
        </div>
      </div>
      <span className={cn(
        "font-medium",
        config.color,
        size === "lg" ? "text-sm" : "text-xs"
      )}>
        {config.label}
      </span>
    </div>
  );
}

export function ReadinessBadge({ level, className }: { level: string; className?: string }) {
  const config = LEVEL_CONFIG[level] ?? LEVEL_CONFIG.NOT_STARTED;
  return (
    <span className={cn(
      "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
      config.bg,
      config.color,
      className
    )}>
      {config.label}
    </span>
  );
}
