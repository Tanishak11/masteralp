"use client";

import { useState } from "react";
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
  Zap,
  Brain,
  Sparkles,
  ShieldAlert,
  Lightbulb,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { SessionQuestionPublic, AnswerFeedback, QuestionPhase } from "@/lib/types/session";
import type { ExtendedAnswer } from "@/lib/types/sandbox";
import { ExtendedQuestion } from "./extended/ExtendedQuestion";

const PHASE_CONFIG: Record<
  string,
  { label: string; icon: LucideIcon; color: string }
> = {
  LEARN_CHECK:     { label: "Quick Check",      icon: HelpCircle, color: "text-muted-foreground" },
  PRACTICE:        { label: "Practice",          icon: Target,     color: "text-primary" },
  REPAIR:          { label: "Repair",            icon: HelpCircle, color: "text-muted-foreground" },
  MASTERY_CHECK:   { label: "Mastery Check",     icon: Target,     color: "text-emerald-600 dark:text-emerald-400" },
  WARMUP:          { label: "Warm-up",           icon: Target,     color: "text-muted-foreground" },
  GUIDED_PRACTICE: { label: "Guided Practice",   icon: Target,     color: "text-primary" },
  MIXED_CHALLENGE: { label: "Mixed Challenge",   icon: Target,     color: "text-primary" },
  BOSS_CHECK:      { label: "Boss Check",        icon: Target,     color: "text-emerald-600 dark:text-emerald-400" },
  RESCUE:          { label: "Rescue",            icon: HelpCircle, color: "text-amber-600 dark:text-amber-400" },
};

type RenderMode = "tf" | "options" | "text";

function resolveRenderMode(q: SessionQuestionPublic): RenderMode {
  const t = q.questionType?.toUpperCase();
  if (t === "TRUE_FALSE") return "tf";
  if (t === "SHORT_ANSWER" || t === "LONG_ANSWER") return "text";
  if (t === "MULTIPLE_CHOICE" || t === "MULTIPLE_SELECT") {
    return q.options && q.options.length >= 2 ? "options" : "text";
  }
  if (q.options && q.options.length === 2) {
    const normalized = q.options.map((o) => o.trim().toLowerCase());
    if (normalized.includes("true") && normalized.includes("false")) return "tf";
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
    /// Phase 18 — extended-type discriminated answer payload. Set by
    /// the per-type editors when `question.extendedType` is non-null.
    extendedAnswer?: ExtendedAnswer;
    confidence: number;
    timeMs: number;
  }) => Promise<AnswerFeedback>;
  feedback: AnswerFeedback | null;
  onNext: () => void;
  isSubmitting: boolean;
}

export function QuestionPhase(props: QuestionPhaseProps) {
  // Phase 18 — extended-type questions have their own renderer flow,
  // hosted by ExtendedQuestion which manages its own hooks. Dispatch
  // *before* this component's hooks declare to keep both call sites
  // hook-pure.
  if (props.question.extendedType) {
    return (
      <ExtendedQuestion
        question={props.question}
        phase={props.phase}
        onAnswer={(args) =>
          props.onAnswer({
            questionId: args.questionId,
            extendedAnswer: args.extendedAnswer,
            confidence: args.confidence,
            timeMs: args.timeMs,
          })
        }
        feedback={props.feedback}
        onNext={props.onNext}
        isSubmitting={props.isSubmitting}
      />
    );
  }
  return <LegacyQuestionPhase {...props} />;
}

function LegacyQuestionPhase({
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
  const [showHint, setShowHint] = useState(false);
  const [startTime] = useState(() => Date.now());
  const config = PHASE_CONFIG[phase] ?? PHASE_CONFIG.PRACTICE;
  const Icon = config.icon;
  const renderMode = resolveRenderMode(question);
  const canSubmit = renderMode === "text" ? textAnswer.trim().length > 0 : selectedIndex !== null;

  const handleSubmit = async () => {
    const timeMs = Date.now() - startTime;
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
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      transition={{ duration: 0.25 }}
      className="mx-auto max-w-lg px-4 py-6 sm:px-6"
    >
      {/* Phase pill + source topic */}
      <div className="flex items-center justify-center gap-2 mb-5">
        <div className={cn(
          "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium",
          "bg-muted text-muted-foreground",
        )}>
          <Icon className="h-3 w-3" />
          {config.label}
        </div>
        {question.sourceTopicName && (
          <span className="text-xs text-muted-foreground bg-muted rounded-md px-2 py-0.5">
            {question.sourceTopicName}
          </span>
        )}
      </div>

      {/* Question card */}
      <div className="rounded-xl border border-border/40 bg-card p-6 mb-6">
        <p className="text-base font-semibold leading-relaxed">
          {question.questionText}
        </p>
      </div>

      {/* Hint button (GUIDED_PRACTICE only) */}
      {question.hint && !feedback && (
        <div className="mb-4">
          {showHint ? (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/20 px-4 py-3"
            >
              <div className="flex items-center gap-2 mb-1">
                <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
                <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">Hint</span>
              </div>
              <p className="text-sm text-amber-800 dark:text-amber-200">{question.hint}</p>
            </motion.div>
          ) : (
            <button
              onClick={() => setShowHint(true)}
              className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 hover:text-amber-700 transition-colors"
            >
              <Lightbulb className="h-3.5 w-3.5" />
              Show hint
            </button>
          )}
        </div>
      )}

      {/* Answer area */}
      <div className="mb-5">
        {renderMode === "tf" ? (
          <div className="grid grid-cols-2 gap-3">
            {["True", "False"].map((label, i) => {
              const isSelected = selectedIndex === i;
              const isCorrectOption = feedback && feedback.correctIndex === i;
              const isWrongSelected = feedback && isSelected && !feedback.isCorrect;
              return (
                <motion.button
                  key={label}
                  disabled={!!feedback}
                  onClick={() => setSelectedIndex(i)}
                  animate={isWrongSelected ? { x: [0, -6, 6, -3, 3, 0] } : {}}
                  transition={{ duration: 0.35 }}
                  className={cn(
                    "rounded-lg border py-4 text-base font-bold transition-all",
                    !feedback && isSelected && "border-primary bg-primary/5",
                    !feedback && !isSelected && "border-border hover:border-primary/30",
                    isCorrectOption && "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-700",
                    isWrongSelected && "border-rose-500 bg-rose-50/50 dark:bg-rose-950/20 text-rose-700",
                    feedback && !isCorrectOption && !isWrongSelected && "opacity-40",
                  )}
                >
                  {label}
                </motion.button>
              );
            })}
          </div>
        ) : renderMode === "options" ? (
          <div className="space-y-2.5">
            {(question.options ?? []).map((option, i) => {
              const isSelected = selectedIndex === i;
              const isCorrectOption = feedback && feedback.correctIndex === i;
              const isWrongSelected = feedback && isSelected && !feedback.isCorrect;
              return (
                <motion.button
                  key={i}
                  disabled={!!feedback}
                  onClick={() => setSelectedIndex(i)}
                  animate={isWrongSelected ? { x: [0, -8, 8, -4, 4, 0] } : {}}
                  transition={{ duration: 0.4 }}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left transition-all",
                    !feedback && isSelected && "border-primary bg-primary/5",
                    !feedback && !isSelected && "border-border hover:border-primary/30",
                    isCorrectOption && "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20",
                    isWrongSelected && "border-rose-500 bg-rose-50/50 dark:bg-rose-950/20",
                    feedback && !isCorrectOption && !isWrongSelected && "opacity-40",
                  )}
                >
                  <span className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                    isCorrectOption ? "bg-emerald-500 text-white" :
                    isWrongSelected ? "bg-rose-500 text-white" :
                    isSelected ? "bg-primary text-primary-foreground" :
                    "bg-muted text-muted-foreground",
                  )}>
                    {String.fromCharCode(65 + i)}
                  </span>
                  <span className="flex-1 text-sm">{option}</span>
                  {isCorrectOption && <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />}
                  {isWrongSelected && <XCircle className="h-5 w-5 text-rose-500 shrink-0" />}
                </motion.button>
              );
            })}
          </div>
        ) : (
          <textarea
            value={textAnswer}
            onChange={(e) => setTextAnswer(e.target.value)}
            disabled={!!feedback}
            placeholder="Type your answer..."
            rows={3}
            className="w-full rounded-xl border border-border/60 bg-card px-4 py-3 text-sm focus:border-primary focus:outline-none resize-none"
          />
        )}
      </div>

      {/* Confidence + submit */}
      {!feedback && (
        <div className="space-y-4">
          <ConfidenceSlider value={confidence} onChange={setConfidence} disabled={false} />
          <Button
            size="lg"
            onClick={handleSubmit}
            disabled={!canSubmit || isSubmitting}
            className="w-full rounded-xl font-bold text-base"
          >
            {isSubmitting ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              "Check"
            )}
          </Button>
        </div>
      )}

      {/* Feedback card */}
      <AnimatePresence>
        {feedback && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-3 mt-1"
          >
            {/* Result banner */}
            <FeedbackBanner feedback={feedback} renderMode={renderMode} />

            {/* Process error (where reasoning went wrong) */}
            {feedback.processError && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 px-4 py-3">
                <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 mb-0.5">Where it went wrong</p>
                <p className="text-sm text-amber-800 dark:text-amber-200 leading-relaxed">{feedback.processError}</p>
              </div>
            )}

            {/* Calibration */}
            {feedback.calibrationFeedback && (
              <div className="flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2">
                <Brain className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <p className="text-xs text-muted-foreground">{feedback.calibrationFeedback.message}</p>
              </div>
            )}

            {/* Rescue / repair preamble */}
            {feedback.repairExplanation && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800 px-4 py-3">
                <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 mb-0.5">Let&apos;s fix this</p>
                <p className="text-sm leading-relaxed">{feedback.repairExplanation}</p>
              </div>
            )}

            {/* Next */}
            <Button
              size="lg"
              onClick={onNext}
              className="w-full rounded-lg font-medium text-sm gap-2"
            >
              {feedback.nextPhase === "COMPLETE"
                ? "See Results"
                : feedback.nextPhase === "REFLECTION"
                  ? "Reflect & Finish"
                  : "Continue"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ─── Feedback Banner ──────────────────────────────────────────────────────

function FeedbackBanner({
  feedback,
  renderMode,
}: {
  feedback: AnswerFeedback;
  renderMode: RenderMode;
}) {
  const isPartial =
    feedback.score !== undefined && feedback.score > 0 && feedback.score < 0.7;
  const scorePercent =
    feedback.score !== undefined ? Math.round(feedback.score * 100) : undefined;

  const variant = feedback.isCorrect
    ? "correct"
    : isPartial
      ? "partial"
      : "wrong";

  const styles = {
    correct: {
      bg: "bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-500/20",
      icon: <CheckCircle2 className="h-6 w-6 text-emerald-500" />,
      title: scorePercent !== undefined && scorePercent < 100 ? `${scorePercent}%` : "Correct!",
      titleColor: "text-emerald-700 dark:text-emerald-300",
    },
    partial: {
      bg: "bg-amber-50/50 dark:bg-amber-950/20 border-amber-500/20",
      icon: <CircleDot className="h-6 w-6 text-amber-500" />,
      title: `${scorePercent}% — Partial`,
      titleColor: "text-amber-700 dark:text-amber-300",
    },
    wrong: {
      bg: "bg-rose-50/50 dark:bg-rose-950/20 border-rose-500/20",
      icon: <XCircle className="h-6 w-6 text-rose-500" />,
      title: "Not quite",
      titleColor: "text-rose-700 dark:text-rose-300",
    },
  }[variant];

  return (
    <div className={cn("rounded-xl border px-5 py-4", styles.bg)}>
      <div className="flex items-start gap-3">
        {styles.icon}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className={cn("font-bold", styles.titleColor)}>{styles.title}</span>
            {feedback.xpEarned > 0 && (
              <span className="text-xs font-bold text-amber-600 bg-amber-100 dark:bg-amber-900/30 rounded-full px-2 py-0.5">
                +{feedback.xpEarned} XP
              </span>
            )}
          </div>
          {feedback.explanation && (
            <p className="text-sm text-foreground/70 mt-1.5 leading-relaxed line-clamp-3">
              {feedback.explanation}
            </p>
          )}
          {!feedback.isCorrect && feedback.correctAnswer && renderMode === "text" && (
            <p className="text-xs text-muted-foreground mt-2">
              Expected: <span className="font-medium text-foreground">{feedback.correctAnswer}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
