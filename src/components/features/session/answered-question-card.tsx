"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, XCircle, ChevronDown, CircleDot } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AnsweredQuestion } from "@/lib/types/session";

interface AnsweredQuestionCardProps {
  entry: AnsweredQuestion;
  index: number;
}

export function AnsweredQuestionCard({ entry, index }: AnsweredQuestionCardProps) {
  const [expanded, setExpanded] = useState(false);
  const { question, feedback, selectedIndex } = entry;
  const isPartial = feedback.score !== undefined && feedback.score > 0 && feedback.score < 0.7;
  const scorePercent = feedback.score !== undefined ? Math.round(feedback.score * 100) : undefined;

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-xl border px-4 py-2.5 text-left transition-all",
          feedback.isCorrect
            ? "border-emerald-200 bg-emerald-50/50 dark:border-emerald-800/50 dark:bg-emerald-900/10"
            : isPartial
              ? "border-amber-200 bg-amber-50/50 dark:border-amber-800/50 dark:bg-amber-900/10"
              : "border-red-200 bg-red-50/50 dark:border-red-800/50 dark:bg-red-900/10",
        )}
      >
        {/* Result icon */}
        {feedback.isCorrect ? (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
        ) : isPartial ? (
          <CircleDot className="h-4 w-4 shrink-0 text-amber-500" />
        ) : (
          <XCircle className="h-4 w-4 shrink-0 text-red-500" />
        )}

        {/* Question text — truncated to one line */}
        <p className="flex-1 min-w-0 text-sm truncate">
          {question.questionText}
        </p>

        {/* Right-side badges */}
        <div className="flex items-center gap-2 shrink-0">
          {scorePercent !== undefined && scorePercent > 0 && scorePercent < 100 && (
            <span className={cn(
              "text-xs font-bold tabular-nums",
              feedback.isCorrect ? "text-emerald-600" : isPartial ? "text-amber-600" : "text-red-600",
            )}>
              {scorePercent}%
            </span>
          )}
          {feedback.xpEarned > 0 && (
            <span className="text-xs font-bold text-amber-600 tabular-nums">
              +{feedback.xpEarned}
            </span>
          )}
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 text-muted-foreground transition-transform",
              expanded && "rotate-180",
            )}
          />
        </div>
      </button>

      {/* Expanded detail */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-4 py-3 space-y-2">
              {/* Full question text */}
              <p className="text-sm font-medium">{question.questionText}</p>

              {/* Show options with correct/selected highlighting */}
              {question.options && (
                <div className="space-y-1">
                  {question.options.map((opt, i) => (
                    <div
                      key={i}
                      className={cn(
                        "flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs",
                        feedback.correctIndex === i &&
                          "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400",
                        selectedIndex === i &&
                          !feedback.isCorrect &&
                          feedback.correctIndex !== i &&
                          "bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400",
                        feedback.correctIndex !== i &&
                          selectedIndex !== i &&
                          "text-muted-foreground",
                      )}
                    >
                      <span className="font-semibold">
                        {String.fromCharCode(65 + i)}.
                      </span>
                      <span className="flex-1">{opt}</span>
                      {feedback.correctIndex === i && (
                        <CheckCircle2 className="h-3 w-3 ml-auto shrink-0" />
                      )}
                      {selectedIndex === i && feedback.correctIndex !== i && (
                        <XCircle className="h-3 w-3 ml-auto shrink-0" />
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Text answer display */}
              {entry.textAnswer && (
                <div className="rounded-lg bg-muted/50 px-3 py-2">
                  <p className="text-xs text-muted-foreground mb-0.5">Your answer:</p>
                  <p className="text-sm">{entry.textAnswer}</p>
                </div>
              )}

              {/* Explanation */}
              {feedback.explanation && (
                <p className="text-xs text-muted-foreground border-l-2 border-border pl-3">
                  {feedback.explanation}
                </p>
              )}

              {/* Calibration */}
              {feedback.calibrationFeedback && (
                <p className="text-xs text-muted-foreground italic">
                  {feedback.calibrationFeedback.label}:{" "}
                  {feedback.calibrationFeedback.message}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
