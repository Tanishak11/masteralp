"use client";

import { cn } from "@/lib/utils";
import {
  Zap,
  Target,
  BookOpen,
  TrendingUp,
  TrendingDown,
  Minus,
  Clock,
  AlertCircle,
  ChevronRight,
} from "lucide-react";

interface WeakArea {
  name: string;
  score: number;
  type: "misconception" | "gap" | "unstable";
  reason: string;
  missionId: string | null;
  trend: "improving" | "declining" | "stagnant" | "new";
  urgency: "critical" | "important" | "recommended";
  confidenceSignal: string | null;
  estimatedMinutes: number;
}

interface WeakAreaListProps {
  areas: WeakArea[];
  onAreaClick: (missionId: string) => void;
  hideHeader?: boolean;
}

const TYPE_CONFIG = {
  misconception: {
    icon: Zap,
    label: "Misconception",
    bg: "bg-red-50 dark:bg-red-950/50",
    text: "text-red-700 dark:text-red-300",
    bar: "bg-red-500",
  },
  gap: {
    icon: Target,
    label: "Knowledge gap",
    bg: "bg-amber-50 dark:bg-amber-950/50",
    text: "text-amber-700 dark:text-amber-300",
    bar: "bg-amber-500",
  },
  unstable: {
    icon: BookOpen,
    label: "Needs reinforcement",
    bg: "bg-blue-50 dark:bg-blue-950/50",
    text: "text-blue-700 dark:text-blue-300",
    bar: "bg-blue-500",
  },
};

const TREND_CONFIG = {
  improving: { icon: TrendingUp, label: "Improving", color: "text-emerald-600 dark:text-emerald-400" },
  declining: { icon: TrendingDown, label: "Declining", color: "text-red-600 dark:text-red-400" },
  stagnant: { icon: Minus, label: "No change", color: "text-muted-foreground" },
  new: { icon: AlertCircle, label: "New", color: "text-blue-600 dark:text-blue-400" },
};

export function WeakAreaList({ areas, onAreaClick, hideHeader }: WeakAreaListProps) {
  if (areas.length === 0) return null;

  return (
    <div className="space-y-3">
      {!hideHeader && (
        <div className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-amber-500" />
          <h3 className="text-sm font-semibold">Areas That Need Attention</h3>
          <span className="text-xs text-muted-foreground">({areas.length})</span>
        </div>
      )}

      <div className="space-y-2">
        {areas.map((area) => {
          const config = TYPE_CONFIG[area.type];
          const trendConfig = TREND_CONFIG[area.trend];
          const Icon = config.icon;
          const TrendIcon = trendConfig.icon;

          return (
            <button
              key={area.name}
              onClick={() => area.missionId && onAreaClick(area.missionId)}
              disabled={!area.missionId}
              className={cn(
                "w-full text-left rounded-xl border bg-card p-4 transition-all",
                area.missionId && "hover:shadow-sm hover:border-primary/20 cursor-pointer",
                area.urgency === "critical" && "border-l-3 border-l-red-400 dark:border-l-red-600"
              )}
            >
              <div className="flex items-start gap-3">
                <div className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                  config.bg
                )}>
                  <Icon className={cn("h-4 w-4", config.text)} />
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium text-sm truncate">{area.name}</span>
                      <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-medium", config.bg, config.text)}>
                        {config.label}
                      </span>
                    </div>
                    {area.missionId && <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />}
                  </div>

                  <p className="text-xs text-muted-foreground leading-relaxed">{area.reason}</p>

                  {area.confidenceSignal && (
                    <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1">
                      <AlertCircle className="h-3 w-3 shrink-0" />
                      {area.confidenceSignal}
                    </p>
                  )}

                  <div className="flex items-center gap-4">
                    {/* Mastery bar */}
                    <div className="flex-1 max-w-32">
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="text-[10px] text-muted-foreground">Mastery</span>
                        <span className="text-[10px] font-medium tabular-nums">{Math.round(area.score)}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className={cn("h-full rounded-full transition-all", config.bar)}
                          style={{ width: `${Math.min(100, Math.max(2, area.score))}%` }}
                        />
                      </div>
                    </div>

                    <span className={cn("flex items-center gap-1 text-[10px] font-medium", trendConfig.color)}>
                      <TrendIcon className="h-3 w-3" />
                      {trendConfig.label}
                    </span>

                    <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      ~{area.estimatedMinutes}m
                    </span>
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
