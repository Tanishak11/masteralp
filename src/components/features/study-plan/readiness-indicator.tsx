"use client";

import { cn } from "@/lib/utils";

interface ReadinessIndicatorProps {
  score: number;
  level: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const LEVEL_CONFIG: Record<string, { label: string; color: string; bg: string; ringColor: string }> = {
  NOT_STARTED: { label: "Not started", color: "text-zinc-400", bg: "bg-zinc-100 dark:bg-zinc-800", ringColor: "#a1a1aa" },
  NEEDS_WORK: { label: "Needs work", color: "text-destructive", bg: "bg-destructive/10", ringColor: "#ef4444" },
  IMPROVING: { label: "Improving", color: "text-warning", bg: "bg-warning/10", ringColor: "#f59e0b" },
  NEARLY_READY: { label: "Nearly ready", color: "text-info", bg: "bg-info/10", ringColor: "#3b82f6" },
  RETAKE_READY: { label: "Retake ready", color: "text-success", bg: "bg-success/10", ringColor: "#10b981" },
};

export function ReadinessIndicator({ score, level, size = "md", className }: ReadinessIndicatorProps) {
  const config = LEVEL_CONFIG[level] ?? LEVEL_CONFIG.NOT_STARTED;
  const dims = size === "lg" ? 104 : size === "md" ? 72 : 52;
  const strokeWidth = size === "lg" ? 7 : size === "md" ? 5 : 4;
  const radius = (dims - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;

  return (
    <div className={cn("flex flex-col items-center gap-2", className)}>
      <div className="relative" style={{ width: dims, height: dims }}>
        <svg width={dims} height={dims} className="-rotate-90">
          <circle cx={dims / 2} cy={dims / 2} r={radius} fill="none" className="progress-ring-track" strokeWidth={strokeWidth} />
          <circle
            cx={dims / 2} cy={dims / 2} r={radius} fill="none"
            stroke={config.ringColor} strokeWidth={strokeWidth} strokeLinecap="round"
            strokeDasharray={circumference} strokeDashoffset={offset}
            style={{ transition: "stroke-dashoffset 1s cubic-bezier(0.22, 1, 0.36, 1)", filter: `drop-shadow(0 0 6px ${config.ringColor}40)` }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={cn("font-black tabular-nums", config.color, size === "lg" ? "text-2xl" : size === "md" ? "text-base" : "text-xs")}>
            {Math.round(score)}%
          </span>
        </div>
      </div>
      <span className={cn("font-semibold", config.color, size === "lg" ? "text-sm" : "text-[11px]")}>
        {config.label}
      </span>
    </div>
  );
}

export function ReadinessBadge({ level, className }: { level: string; className?: string }) {
  const config = LEVEL_CONFIG[level] ?? LEVEL_CONFIG.NOT_STARTED;
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold", config.bg, config.color, className)}>
      {config.label}
    </span>
  );
}
