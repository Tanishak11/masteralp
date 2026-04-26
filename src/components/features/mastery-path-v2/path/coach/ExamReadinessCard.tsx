import { Trophy } from "lucide-react";

import { cn } from "@/lib/utils";
import type { CoachExamReadiness } from "@/lib/services/path-view-model";

import { CoachCardShell } from "./CoachCardShell";

interface Props {
  examReadiness: CoachExamReadiness;
}

const TONE_TEXT = {
  success: "text-emerald-300",
  warning: "text-amber-300",
  destructive: "text-rose-300",
} as const;

const TONE_RING = {
  success: "ring-emerald-300/30 bg-emerald-500/10",
  warning: "ring-amber-300/30 bg-amber-500/10",
  destructive: "ring-rose-300/30 bg-rose-500/10",
} as const;

/**
 * Final card in the rail. Shows the projected final grade plus a delta chip
 * for "what completing today's action would buy you" — the rail's most direct
 * answer to "is the agent actually helping?"
 */
export function ExamReadinessCard({ examReadiness }: Props) {
  const { score, letter, tone, deltaIfTodayCompleted } = examReadiness;

  return (
    <CoachCardShell
      eyebrow="Exam readiness"
      icon={<Trophy className="h-3 w-3" />}
      tone="primary"
    >
      <div className="flex items-end gap-2">
        <span className={cn("text-2xl font-bold leading-none tabular-nums", TONE_TEXT[tone])}>
          {letter}
        </span>
        <span className="text-[11px] text-muted-foreground tabular-nums">
          ({Math.round(score)}%)
        </span>
      </div>
      <div className="mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ring-1">
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 ring-1",
            TONE_RING.success,
            TONE_TEXT.success,
          )}
        >
          +{deltaIfTodayCompleted.toFixed(1)} pts
        </span>
        <span className="text-muted-foreground">if you finish today</span>
      </div>
    </CoachCardShell>
  );
}
