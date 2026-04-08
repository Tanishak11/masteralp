"use client";

import { cn } from "@/lib/utils";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";

interface PointFeedbackProps {
  points: number;
  isCorrect: boolean;
  confidence: number;
  className?: string;
  animate?: boolean;
}

export function PointFeedback({
  points,
  isCorrect,
  confidence,
  className,
  animate = true,
}: PointFeedbackProps) {
  const isPositive = points > 0;
  const isNeutral = points === 0;

  const feedbackText = getFeedbackText(isCorrect, confidence);

  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-all",
        isPositive &&
          "bg-success/10 border border-success/30 dark:bg-emerald-950 dark:border-emerald-800",
        !isPositive &&
          !isNeutral &&
          "bg-destructive/10 border border-destructive/30 dark:bg-red-950 dark:border-red-800",
        isNeutral &&
          "bg-zinc-50 border border-zinc-200 dark:bg-zinc-900 dark:border-zinc-700",
        animate && "animate-in slide-in-from-bottom-2 fade-in duration-300",
        className
      )}
    >
      <div
        className={cn(
          "flex h-7 w-7 items-center justify-center rounded-full",
          isPositive && "bg-success/10 dark:bg-emerald-900",
          !isPositive && !isNeutral && "bg-destructive/10 dark:bg-red-900",
          isNeutral && "bg-zinc-100 dark:bg-zinc-800"
        )}
      >
        {isPositive ? (
          <TrendingUp className="h-4 w-4 text-success dark:text-emerald-400" />
        ) : isNeutral ? (
          <Minus className="h-4 w-4 text-zinc-500" />
        ) : (
          <TrendingDown className="h-4 w-4 text-destructive dark:text-red-400" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              "font-bold tabular-nums",
              isPositive && "text-success dark:text-emerald-300",
              !isPositive &&
                !isNeutral &&
                "text-destructive dark:text-red-300",
              isNeutral && "text-zinc-600 dark:text-zinc-400"
            )}
          >
            {isPositive ? "+" : ""}
            {points} pts
          </span>
        </div>
        <p className="text-[11px] text-muted-foreground leading-tight">
          {feedbackText}
        </p>
      </div>
    </div>
  );
}

function getFeedbackText(isCorrect: boolean, confidence: number): string {
  if (isCorrect && confidence >= 4) {
    return "True mastery — confident and correct";
  }
  if (isCorrect && confidence === 3) {
    return "Correct, but build more confidence";
  }
  if (isCorrect && confidence <= 2) {
    return "Got it right, but you weren't sure — review this";
  }
  if (!isCorrect && confidence >= 4) {
    return "Overconfident miss — this needs attention";
  }
  if (!isCorrect && confidence === 3) {
    return "Wrong, but you sensed uncertainty — study this";
  }
  if (!isCorrect && confidence <= 2) {
    return "Honest uncertainty — smaller penalty, keep learning";
  }
  return "";
}

export function PointsSummary({
  totalPoints,
  questionsAnswered,
  correctCount,
  className,
}: {
  totalPoints: number;
  questionsAnswered: number;
  correctCount: number;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-4 rounded-xl border p-3 text-sm",
        totalPoints >= 0
          ? "border-success/30 bg-success/50 dark:border-emerald-800 dark:bg-emerald-950/50"
          : "border-destructive/30 bg-destructive/50 dark:border-red-800 dark:bg-red-950/50",
        className
      )}
    >
      <div className="text-center">
        <p
          className={cn(
            "text-xl font-bold tabular-nums",
            totalPoints >= 0
              ? "text-success dark:text-emerald-300"
              : "text-destructive dark:text-red-300"
          )}
        >
          {totalPoints >= 0 ? "+" : ""}
          {totalPoints}
        </p>
        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">
          Points
        </p>
      </div>
      <div className="h-8 w-px bg-border" />
      <div className="text-center">
        <p className="text-lg font-semibold tabular-nums">
          {correctCount}/{questionsAnswered}
        </p>
        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">
          Correct
        </p>
      </div>
      <div className="h-8 w-px bg-border" />
      <div className="text-center">
        <p className="text-lg font-semibold tabular-nums">
          {questionsAnswered > 0
            ? Math.round((correctCount / questionsAnswered) * 100)
            : 0}
          %
        </p>
        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">
          Accuracy
        </p>
      </div>
    </div>
  );
}
