"use client";

import { useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { ConfidenceSlider } from "./confidence-slider";
import {
  CheckCircle2,
  XCircle,
  ArrowRight,
  Loader2,
  Target,
  HelpCircle,
  Trophy,
  CircleDot,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { SessionQuestionPublic, AnswerFeedback, QuestionPhase } from "@/lib/types/session";

const PHASE_CONFIG: Record<
  QuestionPhase,
  { label: string; icon: React.ElementType; color: string }
> = {
  LEARN_CHECK: { label: "Quick Check", icon: HelpCircle, color: "text-sky-500 bg-sky-500/10" },
  PRACTICE: { label: "Practice", icon: Target, color: "text-primary bg-primary/10" },
  REPAIR: { label: "Repair", icon: HelpCircle, color: "text-amber-500 bg-amber-500/10" },
  MASTERY_CHECK: { label: "Mastery Check", icon: Trophy, color: "text-emerald-500 bg-emerald-500/10" },
};

type RenderMode = "tf" | "options" | "text";

/**
 * Determine how to render a question. Uses explicit `questionType` when
 * available, otherwise applies heuristics based on the options array.
 * This is the rendering-side safety net — even if the generator produces
 * a TRUE_FALSE with options:null, we render it correctly.
 */
function resolveRenderMode(q: SessionQuestionPublic): RenderMode {
  const t = q.questionType?.toUpperCase();
  if (t === "TRUE_FALSE") return "tf";
  if (t === "SHORT_ANSWER" || t === "LONG_ANSWER") return "text";
  if (t === "MULTIPLE_CHOICE" || t === "MULTIPLE_SELECT") {
    return q.options && q.options.length >= 2 ? "options" : "text";
  }
  // No explicit type — heuristic fallback for legacy data.
  if (q.options && q.options.length === 2) {
    const normalized = q.options.map((o) => o.trim().toLowerCase());
    if (normalized.includes("true") && normalized.includes("false")) {
      return "tf";
    }
  }
  if (q.options && q.options.length >= 2) return "options";
  return "text";
}

interface QuestionPhaseProps {
  question: SessionQuestionPublic;
  phase: QuestionPhase;
  onAnswer: (answer: {
    questionId: string;
    selectedIndex?: number;
    text?: string;
    confidence: number;
    timeMs: number;
  }) => Promise<AnswerFeedback>;
  feedback: AnswerFeedback | null;
  onNext: () => void;
  isSubmitting: boolean;
}

export function QuestionPhase({
  question,
  phase,
  onAnswer,
  feedback,
  onNext,
  isSubmitting,
}: QuestionPhaseProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [textAnswer, setTextAnswer] = useState("");
  const [confidence, setConfidence] = useState(3);
  const startTime = useRef(Date.now());
  const config = PHASE_CONFIG[phase];
  const Icon = config.icon;

  // Determine render mode from explicit questionType (if set) with
  // heuristic fallback for legacy data. TRUE_FALSE always renders as
  // two buttons even if options is null — prevents the "T/F renders as
  // short-answer" bug.
  const renderMode = resolveRenderMode(question);
  const canSubmit =
    renderMode === "text"
      ? textAnswer.trim().length > 0
      : selectedIndex !== null;

  const handleSubmit = async () => {
    const timeMs = Date.now() - startTime.current;
    await onAnswer({
      questionId: question.id,
      selectedIndex: selectedIndex ?? undefined,
      text: renderMode === "text" ? textAnswer : undefined,
      confidence,
      timeMs,
    });
  };

  return (
    <motion.div
      key={question.id}
      initial={{ opacity: 0, x: 30 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -30 }}
      className="mx-auto max-w-2xl px-4 py-6 sm:px-6"
    >
      {/* Phase label */}
      <div className="mb-6 flex items-center justify-center">
        <div className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold", config.color)}>
          <Icon className="h-3.5 w-3.5" />
          {config.label}
          {question.difficulty !== "MEDIUM" && (
            <span className="ml-1 opacity-60">· {question.difficulty}</span>
          )}
        </div>
      </div>

      {/* Question text */}
      <div className="mb-6">
        <h3 className="text-lg font-semibold leading-relaxed">{question.questionText}</h3>
      </div>

      {/* Confidence (before answering) */}
      {!feedback && (
        <div className="mb-5">
          <ConfidenceSlider value={confidence} onChange={setConfidence} disabled={!!feedback} />
        </div>
      )}

      {/* Options or text input — type-aware rendering */}
      {renderMode === "tf" ? (
        <div className="grid grid-cols-2 gap-3 mb-6">
          {["True", "False"].map((label, i) => {
            const isSelected = selectedIndex === i;
            const isCorrectOption = feedback && feedback.correctIndex === i;
            const isWrongSelected = feedback && isSelected && !feedback.isCorrect;
            return (
              <motion.button
                key={label}
                type="button"
                disabled={!!feedback}
                onClick={() => setSelectedIndex(i)}
                animate={isWrongSelected ? { x: [0, -6, 6, -3, 3, 0] } : {}}
                transition={{ duration: 0.35 }}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-xl border py-4 text-base font-semibold transition-all",
                  !feedback && isSelected && "border-primary bg-primary/5 ring-1 ring-primary/20",
                  !feedback && !isSelected && "border-border hover:border-primary/30 hover:bg-muted/30",
                  isCorrectOption && "border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20",
                  isWrongSelected && "border-red-500 bg-red-50 dark:bg-red-900/20",
                  feedback && !isCorrectOption && !isWrongSelected && "opacity-50",
                )}
              >
                {label}
                {isCorrectOption && <CheckCircle2 className="h-5 w-5 text-emerald-500" />}
                {isWrongSelected && <XCircle className="h-5 w-5 text-red-500" />}
              </motion.button>
            );
          })}
        </div>
      ) : renderMode === "options" ? (
        <div className="space-y-2 mb-6">
          {(question.options ?? []).map((option, i) => {
            const isSelected = selectedIndex === i;
            const isCorrectOption = feedback && feedback.correctIndex === i;
            const isWrongSelected = feedback && isSelected && !feedback.isCorrect;

            return (
              <motion.button
                key={i}
                type="button"
                disabled={!!feedback}
                onClick={() => setSelectedIndex(i)}
                animate={
                  isWrongSelected ? { x: [0, -8, 8, -4, 4, 0] } : {}
                }
                transition={{ duration: 0.4 }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-all",
                  !feedback && isSelected && "border-primary bg-primary/5 ring-1 ring-primary/20",
                  !feedback && !isSelected && "border-border hover:border-primary/30 hover:bg-muted/30",
                  isCorrectOption && "border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20",
                  isWrongSelected && "border-red-500 bg-red-50 dark:bg-red-900/20",
                  feedback && !isCorrectOption && !isWrongSelected && "opacity-50",
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                    isCorrectOption && "border-emerald-500 bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400",
                    isWrongSelected && "border-red-500 bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400",
                    !feedback && isSelected && "border-primary bg-primary/10 text-primary",
                    !feedback && !isSelected && "border-border",
                  )}
                >
                  {String.fromCharCode(65 + i)}
                </span>
                <span className="flex-1">{option}</span>
                {isCorrectOption && <CheckCircle2 className="h-5 w-5 text-emerald-500" />}
                {isWrongSelected && <XCircle className="h-5 w-5 text-red-500" />}
              </motion.button>
            );
          })}
        </div>
      ) : (
        <div className="mb-6">
          <textarea
            value={textAnswer}
            onChange={(e) => setTextAnswer(e.target.value)}
            disabled={!!feedback}
            placeholder="Type your answer..."
            className="w-full rounded-xl border border-border bg-card px-4 py-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/20 min-h-[80px] resize-none"
          />
        </div>
      )}

      {/* Submit button */}
      {!feedback && (
        <Button
          size="lg"
          onClick={handleSubmit}
          disabled={!canSubmit || isSubmitting}
          className="w-full rounded-xl font-semibold"
        >
          {isSubmitting ? <Loader2 className="h-5 w-5 animate-spin" /> : "Submit Answer"}
        </Button>
      )}

      {/* Feedback */}
      <AnimatePresence>
        {feedback && (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-4"
          >
            {/* Correct / Partial / Wrong banner */}
            {(() => {
              const isPartial = feedback.score !== undefined
                && feedback.score > 0
                && feedback.score < 0.7;
              const scorePercent = feedback.score !== undefined
                ? Math.round(feedback.score * 100)
                : undefined;

              let bannerClass: string;
              let icon: React.ReactNode;
              let label: string;

              if (feedback.isCorrect) {
                bannerClass = "bg-emerald-50 border border-emerald-200 dark:bg-emerald-900/20 dark:border-emerald-800";
                icon = <CheckCircle2 className="h-5 w-5 text-emerald-500" />;
                label = scorePercent !== undefined && scorePercent < 100
                  ? `${scorePercent}% — Correct!`
                  : "Correct!";
              } else if (isPartial) {
                bannerClass = "bg-amber-50 border border-amber-200 dark:bg-amber-900/20 dark:border-amber-800";
                icon = <CircleDot className="h-5 w-5 text-amber-500" />;
                label = `${scorePercent}% — Partial credit`;
              } else {
                bannerClass = "bg-red-50 border border-red-200 dark:bg-red-900/20 dark:border-red-800";
                icon = <XCircle className="h-5 w-5 text-red-500" />;
                label = scorePercent !== undefined && scorePercent > 0
                  ? `${scorePercent}% — Not quite`
                  : "Not quite";
              }

              const labelColor = feedback.isCorrect
                ? "text-emerald-700 dark:text-emerald-400"
                : isPartial
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-red-700 dark:text-red-400";

              return (
                <div className={cn("rounded-xl px-5 py-4", bannerClass)}>
                  <div className="flex items-center gap-2 mb-1">
                    {icon}
                    <span className={cn("text-sm font-semibold", labelColor)}>
                      {label}
                    </span>
                    {feedback.xpEarned > 0 && (
                      <span className="ml-auto text-xs font-bold text-amber-600">+{feedback.xpEarned} XP</span>
                    )}
                  </div>
                  {feedback.explanation && (
                    <p className="text-sm text-foreground/80">{feedback.explanation}</p>
                  )}
                  {/* Show expected answer for partial/wrong text answers */}
                  {!feedback.isCorrect && feedback.correctAnswer && renderMode === "text" && (
                    <p className="text-sm mt-2 text-foreground/60">
                      <span className="font-medium">Expected:</span> {feedback.correctAnswer}
                    </p>
                  )}
                </div>
              );
            })()}

            {/* Calibration feedback */}
            {feedback.calibrationFeedback && (
              <div className="rounded-lg bg-muted/50 border border-border/60 px-4 py-3">
                <p className="text-xs font-semibold text-muted-foreground mb-0.5">
                  {feedback.calibrationFeedback.label}
                </p>
                <p className="text-sm">{feedback.calibrationFeedback.message}</p>
              </div>
            )}

            {/* Repair explanation */}
            {feedback.repairExplanation && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 dark:bg-amber-900/20 dark:border-amber-800 px-5 py-4">
                <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 mb-1">
                  Let&apos;s rebuild this
                </p>
                <p className="text-sm">{feedback.repairExplanation}</p>
              </div>
            )}

            {/* Next button */}
            <Button
              size="lg"
              onClick={onNext}
              className="w-full gap-2 rounded-xl font-semibold"
            >
              {feedback.nextPhase === "COMPLETE"
                ? "See Results"
                : feedback.nextPhase === "REPAIR" && feedback.repairExplanation
                  ? "Continue to Review"
                  : "Next Question"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
