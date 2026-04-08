"use client";

import { cn } from "@/lib/utils";
import {
  Flame,
  Zap,
  Target,
  GraduationCap,
  Brain,
} from "lucide-react";

interface SmartHeaderProps {
  greeting: string;
  statusMessage: string;
  metrics: {
    readinessScore: number;
    readinessLevel: string;
    streakDays: number;
    totalXp: number;
    level: number;
    weeklyXp: number;
    calibrationScore: number | null;
    totalMissionsCompleted: number;
    totalMissions: number;
  };
}

const READINESS_COLORS: Record<string, string> = {
  NOT_STARTED: "text-zinc-500",
  NEEDS_WORK: "text-red-600 dark:text-red-400",
  IMPROVING: "text-amber-600 dark:text-amber-400",
  NEARLY_READY: "text-blue-600 dark:text-blue-400",
  RETAKE_READY: "text-emerald-600 dark:text-emerald-400",
};

const READINESS_LABELS: Record<string, string> = {
  NOT_STARTED: "Getting started",
  NEEDS_WORK: "Needs work",
  IMPROVING: "Improving",
  NEARLY_READY: "Nearly ready",
  RETAKE_READY: "Strong",
};

export function SmartHeader({ greeting, statusMessage, metrics }: SmartHeaderProps) {
  const completionPct = metrics.totalMissions > 0
    ? Math.round((metrics.totalMissionsCompleted / metrics.totalMissions) * 100)
    : 0;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{greeting}</h1>
        <p className="text-muted-foreground mt-1 text-sm">{statusMessage}</p>
      </div>

      <div className="flex flex-wrap gap-3">
        {/* Readiness */}
        <MetricPill
          icon={Target}
          iconColor="text-primary"
          label="Readiness"
          value={`${Math.round(metrics.readinessScore)}%`}
          valueColor={READINESS_COLORS[metrics.readinessLevel]}
          sublabel={READINESS_LABELS[metrics.readinessLevel]}
        />

        {/* Streak */}
        {metrics.streakDays > 0 && (
          <MetricPill
            icon={Flame}
            iconColor="text-orange-500"
            label="Streak"
            value={`${metrics.streakDays}d`}
            sublabel={metrics.streakDays >= 7 ? "On fire" : "Keep going"}
          />
        )}

        {/* XP / Level */}
        <MetricPill
          icon={Zap}
          iconColor="text-amber-500"
          label={`Level ${metrics.level}`}
          value={`${metrics.totalXp.toLocaleString()} XP`}
          sublabel={metrics.weeklyXp > 0 ? `+${metrics.weeklyXp} this week` : undefined}
        />

        {/* Plan Progress */}
        {metrics.totalMissions > 0 && (
          <MetricPill
            icon={GraduationCap}
            iconColor="text-emerald-500"
            label="Plan"
            value={`${completionPct}%`}
            sublabel={`${metrics.totalMissionsCompleted}/${metrics.totalMissions} topics`}
          />
        )}

        {/* Calibration */}
        {metrics.calibrationScore != null && (
          <MetricPill
            icon={Brain}
            iconColor="text-blue-500"
            label="Calibration"
            value={`${Math.round(metrics.calibrationScore * 100)}%`}
            sublabel="Confidence accuracy"
          />
        )}
      </div>
    </div>
  );
}

function MetricPill({
  icon: Icon,
  iconColor,
  label,
  value,
  valueColor,
  sublabel,
}: {
  icon: typeof Flame;
  iconColor: string;
  label: string;
  value: string;
  valueColor?: string;
  sublabel?: string;
}) {
  return (
    <div className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2">
      <Icon className={cn("h-4 w-4 shrink-0", iconColor)} />
      <div className="min-w-0">
        <div className="flex items-baseline gap-1.5">
          <span className={cn("text-sm font-bold tabular-nums", valueColor)}>{value}</span>
          <span className="text-[10px] text-muted-foreground">{label}</span>
        </div>
        {sublabel && (
          <p className="text-[10px] text-muted-foreground">{sublabel}</p>
        )}
      </div>
    </div>
  );
}
