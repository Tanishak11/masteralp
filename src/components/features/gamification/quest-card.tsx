"use client";

import { cn } from "@/lib/utils";
import { Sparkles, CheckCircle2, Circle } from "lucide-react";

interface QuestData {
  id: string;
  questType: string;
  title: string;
  description: string | null;
  target: number;
  current: number;
  xpReward: number;
  isCompleted: boolean;
}

export function QuestCard({
  quest,
  className,
}: {
  quest: QuestData;
  className?: string;
}) {
  const progress = quest.target > 0 ? (quest.current / quest.target) * 100 : 0;

  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl border p-3 transition-all",
        quest.isCompleted
          ? "border-emerald-200 bg-emerald-50/50 dark:border-emerald-800 dark:bg-emerald-950/50 opacity-70"
          : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700",
        className
      )}
    >
      <div className="shrink-0">
        {quest.isCompleted ? (
          <CheckCircle2 className="h-5 w-5 text-emerald-500" />
        ) : (
          <Circle className="h-5 w-5 text-zinc-300 dark:text-zinc-600" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p
          className={cn(
            "text-sm font-medium leading-snug",
            quest.isCompleted && "line-through text-muted-foreground"
          )}
        >
          {quest.title}
        </p>
        {!quest.isCompleted && (
          <div className="mt-1.5 flex items-center gap-2">
            <div className="flex-1 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
            <span className="text-[10px] text-muted-foreground tabular-nums">
              {quest.current}/{quest.target}
            </span>
          </div>
        )}
      </div>
      <div className="shrink-0 flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
        <Sparkles className="h-3 w-3" />
        +{quest.xpReward}
      </div>
    </div>
  );
}

export function DailyQuestList({
  quests,
  className,
}: {
  quests: QuestData[];
  className?: string;
}) {
  if (quests.length === 0) return null;

  const completed = quests.filter((q) => q.isCompleted).length;
  const totalXp = quests.reduce((s, q) => s + q.xpReward, 0);

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold">Today&apos;s Missions</h3>
          <span className="text-xs text-muted-foreground">
            {completed}/{quests.length} complete
          </span>
        </div>
        <div className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
          <Sparkles className="h-3 w-3" />
          {totalXp} XP available
        </div>
      </div>
      <div className="space-y-2">
        {quests.map((quest) => (
          <QuestCard key={quest.id} quest={quest} />
        ))}
      </div>
    </div>
  );
}
