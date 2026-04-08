"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Zap,
  BookOpen,
  Play,
  Clock,
  Lightbulb,
  Swords,
} from "lucide-react";

interface QuickStudySuggestion {
  title: string;
  description: string;
  type: "micro_lesson" | "practice_drill" | "review_explanation" | "boss_round";
  estimatedMinutes: number;
  reason: string;
  courseId: string;
  topicName: string | null;
  missionId: string | null;
}

interface QuickStudyBarProps {
  suggestions: QuickStudySuggestion[];
  onSuggestionClick: (suggestion: QuickStudySuggestion) => void;
  hideHeader?: boolean;
}

const TYPE_ICONS: Record<string, typeof Zap> = {
  micro_lesson: Lightbulb,
  practice_drill: Play,
  review_explanation: BookOpen,
  boss_round: Swords,
};

const TYPE_COLORS: Record<string, { bg: string; text: string }> = {
  micro_lesson: { bg: "bg-warning/10 dark:bg-amber-950/50 hover:bg-warning/10 dark:hover:bg-amber-950", text: "text-warning dark:text-amber-300" },
  practice_drill: { bg: "bg-info/10 dark:bg-blue-950/50 hover:bg-info/10 dark:hover:bg-blue-950", text: "text-info dark:text-blue-300" },
  review_explanation: { bg: "bg-violet-50 dark:bg-violet-950/50 hover:bg-violet-100 dark:hover:bg-violet-950", text: "text-violet-700 dark:text-violet-300" },
  boss_round: { bg: "bg-destructive/10 dark:bg-red-950/50 hover:bg-destructive/10 dark:hover:bg-red-950", text: "text-destructive dark:text-red-300" },
};

export function QuickStudyBar({ suggestions, onSuggestionClick, hideHeader }: QuickStudyBarProps) {
  if (suggestions.length === 0) return null;

  return (
    <div className="space-y-2.5">
      {!hideHeader && (
        <div className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-warning" />
          <h3 className="text-sm font-semibold">Quick Study</h3>
          <span className="text-xs text-muted-foreground">Got a few minutes?</span>
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {suggestions.map((suggestion, i) => {
          const Icon = TYPE_ICONS[suggestion.type] ?? BookOpen;
          const colors = TYPE_COLORS[suggestion.type] ?? TYPE_COLORS.practice_drill;

          return (
            <Button
              key={i}
              variant="ghost"
              onClick={() => onSuggestionClick(suggestion)}
              className={cn(
                "shrink-0 h-auto py-3 px-4 rounded-xl border transition-all flex flex-col items-start gap-1.5 text-left",
                colors.bg,
                "hover:shadow-sm"
              )}
            >
              <div className="flex items-center gap-2">
                <Icon className={cn("h-3.5 w-3.5", colors.text)} />
                <span className={cn("text-xs font-semibold", colors.text)}>
                  {suggestion.title}
                </span>
              </div>
              <p className="text-[10px] text-muted-foreground line-clamp-1 max-w-48">
                {suggestion.reason}
              </p>
              <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                <Clock className="h-2.5 w-2.5" />
                {suggestion.estimatedMinutes} min
              </span>
            </Button>
          );
        })}
      </div>
    </div>
  );
}
