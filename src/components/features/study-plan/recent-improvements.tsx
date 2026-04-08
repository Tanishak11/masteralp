"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle2, TrendingUp, Award, Flame } from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface RecentWin {
  title: string;
  description: string;
  date: string;
  type: "mission_completed" | "mastery_improved" | "streak_milestone" | "badge_earned";
}

interface Props {
  wins: RecentWin[];
}

const TYPE_ICON: Record<RecentWin["type"], LucideIcon> = {
  mission_completed: CheckCircle2,
  mastery_improved: TrendingUp,
  streak_milestone: Flame,
  badge_earned: Award,
};

const TYPE_TONE: Record<RecentWin["type"], string> = {
  mission_completed: "text-success",
  mastery_improved: "text-success",
  streak_milestone: "text-warning",
  badge_earned: "text-primary",
};

export function RecentImprovements({ wins }: Props) {
  if (wins.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-semibold">Recent improvements</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-3">
          {wins.slice(0, 4).map((w, idx) => {
            const Icon = TYPE_ICON[w.type];
            const tone = TYPE_TONE[w.type];
            return (
              <li key={`${w.type}-${idx}`} className="flex items-start gap-3">
                <div className="shrink-0 pt-0.5">
                  <Icon className={`h-3.5 w-3.5 ${tone}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium leading-snug">{w.title}</p>
                  <p className="text-xs text-muted-foreground leading-snug">
                    {w.description}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
