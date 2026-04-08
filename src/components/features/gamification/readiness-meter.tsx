"use client";

import { cn } from "@/lib/utils";

const READINESS_COLORS: Record<string, { bg: string; text: string; fill: string }> = {
  NOT_READY: {
    bg: "bg-red-100 dark:bg-red-950",
    text: "text-red-700 dark:text-red-300",
    fill: "from-red-400 to-red-500",
  },
  BUILDING: {
    bg: "bg-orange-100 dark:bg-orange-950",
    text: "text-orange-700 dark:text-orange-300",
    fill: "from-orange-400 to-amber-400",
  },
  IMPROVING: {
    bg: "bg-amber-100 dark:bg-amber-950",
    text: "text-amber-700 dark:text-amber-300",
    fill: "from-amber-400 to-yellow-400",
  },
  NEARLY_READY: {
    bg: "bg-blue-100 dark:bg-blue-950",
    text: "text-blue-700 dark:text-blue-300",
    fill: "from-blue-400 to-cyan-400",
  },
  RETAKE_READY: {
    bg: "bg-emerald-100 dark:bg-emerald-950",
    text: "text-emerald-700 dark:text-emerald-300",
    fill: "from-emerald-400 to-green-400",
  },
};

const READINESS_LABELS: Record<string, string> = {
  NOT_READY: "Not ready",
  BUILDING: "Building",
  IMPROVING: "Improving",
  NEARLY_READY: "Nearly ready",
  RETAKE_READY: "Retake ready",
};

interface ReadinessMeterProps {
  score: number;
  label: string;
  className?: string;
  showScore?: boolean;
  size?: "sm" | "md" | "lg";
}

export function ReadinessMeter({
  score,
  label,
  className,
  showScore = true,
  size = "md",
}: ReadinessMeterProps) {
  const config = READINESS_COLORS[label] ?? READINESS_COLORS.NOT_READY;
  const displayLabel = READINESS_LABELS[label] ?? label;

  const heightClass = size === "sm" ? "h-1.5" : size === "lg" ? "h-3" : "h-2";

  return (
    <div className={cn("space-y-1", className)}>
      <div className="flex items-center justify-between">
        <span
          className={cn(
            "font-medium",
            size === "sm" ? "text-[10px]" : "text-xs",
            config.text
          )}
        >
          {displayLabel}
        </span>
        {showScore && (
          <span
            className={cn(
              "font-semibold tabular-nums",
              size === "sm" ? "text-[10px]" : "text-xs",
              config.text
            )}
          >
            {Math.round(score)}%
          </span>
        )}
      </div>
      <div
        className={cn(
          "w-full rounded-full overflow-hidden",
          heightClass,
          "bg-zinc-100 dark:bg-zinc-800"
        )}
      >
        <div
          className={cn(
            "h-full rounded-full bg-gradient-to-r transition-all duration-700",
            config.fill
          )}
          style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
        />
      </div>
    </div>
  );
}

export function TopicHeatDot({
  masteryState,
  size = "md",
}: {
  masteryState: string;
  size?: "sm" | "md" | "lg";
}) {
  const colors: Record<string, string> = {
    NOT_STARTED: "bg-zinc-300 dark:bg-zinc-600",
    LEARNING: "bg-red-400 dark:bg-red-500",
    UNSTABLE: "bg-amber-400 dark:bg-amber-500",
    STRONG: "bg-emerald-400 dark:bg-emerald-500",
    MASTERED: "bg-blue-400 dark:bg-blue-500",
  };

  const sizeClasses = {
    sm: "h-2.5 w-2.5",
    md: "h-3.5 w-3.5",
    lg: "h-5 w-5",
  };

  return (
    <div
      className={cn(
        "rounded-full",
        sizeClasses[size],
        colors[masteryState] ?? colors.NOT_STARTED
      )}
      title={masteryState.replace(/_/g, " ")}
    />
  );
}

export function TopicHeatMap({
  topics,
}: {
  topics: {
    topicName: string;
    masteryState: string;
    readinessScore: number;
    readinessLabel: string;
  }[];
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <TopicHeatDot masteryState="LEARNING" size="sm" /> Weak
        </span>
        <span className="flex items-center gap-1">
          <TopicHeatDot masteryState="UNSTABLE" size="sm" /> Unstable
        </span>
        <span className="flex items-center gap-1">
          <TopicHeatDot masteryState="STRONG" size="sm" /> Strong
        </span>
        <span className="flex items-center gap-1">
          <TopicHeatDot masteryState="MASTERED" size="sm" /> Mastered
        </span>
      </div>
      <div className="space-y-1">
        {topics.map((topic) => (
          <div
            key={topic.topicName}
            className="flex items-center gap-2 text-sm"
          >
            <TopicHeatDot masteryState={topic.masteryState} />
            <span className="flex-1 truncate">{topic.topicName}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {Math.round(topic.readinessScore)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
