"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import {
  Zap,
  Target,
  BookOpen,
  Clock,
  CheckCircle2,
  ChevronRight,
  CalendarDays,
} from "lucide-react";

interface TodayMission {
  id: string;
  type: string;
  title: string;
  estimatedMinutes: number | null;
  masteryScore: number | null;
  status: string;
  urgency: "critical" | "important" | "recommended";
  whyShown: string;
  items: { id: string; isCompleted: boolean }[];
}

interface TodayFocusProps {
  missions: TodayMission[];
  estimatedMinutes: number;
  completedCount: number;
  totalCount: number;
  onMissionClick: (missionId: string) => void;
  hideHeader?: boolean;
}

const TYPE_ICONS: Record<string, typeof Zap> = {
  MISCONCEPTION_CORRECTION: Zap,
  GAP_FILL: Target,
  PRACTICE_DRILL: BookOpen,
};

const URGENCY_DOTS: Record<string, string> = {
  critical: "bg-red-500",
  important: "bg-amber-500",
  recommended: "bg-blue-500",
};

export function TodayFocus({
  missions,
  estimatedMinutes,
  completedCount,
  totalCount,
  onMissionClick,
  hideHeader,
}: TodayFocusProps) {
  const progressPct = totalCount > 0 ? (completedCount / totalCount) * 100 : 0;
  const remaining = missions.filter((m) => m.status !== "COMPLETED");

  return (
    <div className="space-y-3">
      {!hideHeader && (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-semibold">Today&apos;s Focus</h3>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            {estimatedMinutes > 0 && (
              <span className="flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                ~{estimatedMinutes} min
              </span>
            )}
            <span className="tabular-nums font-medium">
              {completedCount}/{totalCount} done
            </span>
          </div>
        </div>
      )}

      {totalCount > 0 && (
        <Progress value={progressPct} className="h-1.5" />
      )}

      {remaining.length === 0 && totalCount > 0 && (
        <Card>
          <CardContent className="py-6 text-center">
            <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
            <p className="font-medium text-sm">All done for today</p>
            <p className="text-xs text-muted-foreground mt-1">
              Come back tomorrow for new recommendations, or explore practice below.
            </p>
          </CardContent>
        </Card>
      )}

      {remaining.length > 0 && (
        <div className="space-y-2">
          {remaining.map((mission, idx) => {
            const Icon = TYPE_ICONS[mission.type] ?? BookOpen;
            const completedItems = mission.items.filter((i) => i.isCompleted).length;
            const totalItems = mission.items.length;
            const topicName = mission.title.replace(/^(Fix|Practice|Learn|Retake Prep):\s*/i, "");

            return (
              <button
                key={mission.id}
                onClick={() => onMissionClick(mission.id)}
                className={cn(
                  "w-full text-left rounded-xl border bg-card p-4 transition-all hover:shadow-sm hover:border-primary/20",
                  idx === 0 && "ring-1 ring-primary/10"
                )}
              >
                <div className="flex items-center gap-3">
                  <div className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                    mission.type === "MISCONCEPTION_CORRECTION" ? "bg-red-100 dark:bg-red-900/50" :
                    mission.type === "GAP_FILL" ? "bg-amber-100 dark:bg-amber-900/50" :
                    "bg-blue-100 dark:bg-blue-900/50"
                  )}>
                    <Icon className={cn(
                      "h-4 w-4",
                      mission.type === "MISCONCEPTION_CORRECTION" ? "text-red-600 dark:text-red-400" :
                      mission.type === "GAP_FILL" ? "text-amber-600 dark:text-amber-400" :
                      "text-blue-600 dark:text-blue-400"
                    )} />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", URGENCY_DOTS[mission.urgency])} />
                      <span className="font-medium text-sm truncate">{topicName}</span>
                      {mission.masteryScore != null && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-normal shrink-0">
                          {Math.round(mission.masteryScore)}%
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{mission.whyShown}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {totalItems > 0 && (
                      <span className="text-[10px] text-muted-foreground tabular-nums">
                        {completedItems}/{totalItems}
                      </span>
                    )}
                    {mission.estimatedMinutes && (
                      <span className="text-[10px] text-muted-foreground">{mission.estimatedMinutes}m</span>
                    )}
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
