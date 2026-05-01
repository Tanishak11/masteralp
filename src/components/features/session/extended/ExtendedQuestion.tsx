"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, XCircle, ArrowRight, CircleDot, Brain } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ConfidenceSlider } from "../confidence-slider";
import { CodeQuestion } from "./CodeQuestion";
import { MathQuestion } from "./MathQuestion";
import { ProofQuestion } from "./ProofQuestion";
import { OpenResponseQuestion } from "./OpenResponseQuestion";
import { RubricBreakdown } from "./RubricBreakdown";
import type {
  AnswerFeedback,
  QuestionPhase,
  SessionQuestionPublic,
} from "@/lib/types/session";
import type { ExtendedAnswer } from "@/lib/types/sandbox";

/**
 * Phase 18 — wrapper that picks the right per-type renderer based on
 * `question.extendedType` + `question.sandboxConfigPublic.kind`. Owns
 * the shared chrome (phase pill, confidence slider, feedback area)
 * and the submit + onAnswer wiring.
 */
export function ExtendedQuestion({
  question,
  phase: _phase,
  onAnswer,
  feedback,
  onNext,
  isSubmitting,
}: {
  question: SessionQuestionPublic;
  phase: QuestionPhase;
  onAnswer: (answer: {
    questionId: string;
    extendedAnswer: ExtendedAnswer;
    confidence: number;
    timeMs: number;
  }) => Promise<AnswerFeedback>;
  feedback: AnswerFeedback | null;
  onNext: () => void;
  isSubmitting: boolean;
}) {
  const [confidence, setConfidence] = useState(3);
  const [startTime] = useState(() => Date.now());
  const config = question.sandboxConfigPublic ?? null;

  async function submit(answer: ExtendedAnswer) {
    await onAnswer({
      questionId: question.id,
      extendedAnswer: answer,
      confidence,
      timeMs: Date.now() - startTime,
    });
  }

  let editor: React.ReactNode = null;
  if (config?.kind === "code") {
    editor = (
      <CodeQuestion
        questionId={question.id}
        language={config.language}
        starterCode={config.starterCode}
        testCaseNames={config.testCaseNames}
        isSubmitting={isSubmitting || feedback !== null}
        onSubmit={(source) =>
          submit({ kind: "code", language: config.language, source })
        }
      />
    );
  } else if (config?.kind === "math") {
    editor = (
      <MathQuestion
        variables={config.variables}
        isSubmitting={isSubmitting || feedback !== null}
        onSubmit={(latex) => submit({ kind: "math", latex })}
      />
    );
  } else if (config?.kind === "proof") {
    editor = (
      <ProofQuestion
        isSubmitting={isSubmitting || feedback !== null}
        onSubmit={(markdown) => submit({ kind: "proof", markdown })}
      />
    );
  } else if (config?.kind === "open_response") {
    editor = (
      <OpenResponseQuestion
        criteria={config.criteria}
        isSubmitting={isSubmitting || feedback !== null}
        onSubmit={(text) => submit({ kind: "open", text })}
      />
    );
  } else {
    editor = (
      <p className="text-xs text-rose-600 dark:text-rose-400">
        This question is misconfigured (extendedType set but no sandboxConfig). Please contact your professor.
      </p>
    );
  }

  return (
    <motion.div
      key={question.id}
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      transition={{ duration: 0.25 }}
      className="mx-auto max-w-3xl px-4 py-6 sm:px-6"
    >
      {/* Question card */}
      <div className="rounded-xl border border-border/40 bg-card p-6 mb-5">
        <div className="flex items-center gap-2 mb-3">
          <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide bg-muted rounded px-2 py-0.5">
            {question.extendedType?.replace(/_/g, " ").toLowerCase()}
          </span>
          {question.sourceTopicName && (
            <span className="text-[10px] text-muted-foreground bg-muted rounded px-2 py-0.5">
              {question.sourceTopicName}
            </span>
          )}
        </div>
        <p className="text-base font-semibold leading-relaxed whitespace-pre-line">
          {question.questionText}
        </p>
      </div>

      {/* Editor (per-type) */}
      <div className="mb-5">{editor}</div>

      {/* Confidence (above the editor's submit button) */}
      {!feedback && (
        <div className="space-y-3">
          <ConfidenceSlider
            value={confidence}
            onChange={setConfidence}
            disabled={isSubmitting}
          />
        </div>
      )}

      {/* Feedback */}
      <AnimatePresence>
        {feedback && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-3 mt-4"
          >
            <FeedbackBanner feedback={feedback} />

            {feedback.rubricBreakdown && (
              <RubricBreakdown breakdown={feedback.rubricBreakdown} />
            )}

            {feedback.calibrationFeedback && (
              <div className="flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2">
                <Brain className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <p className="text-xs text-muted-foreground">
                  {feedback.calibrationFeedback.message}
                </p>
              </div>
            )}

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

function FeedbackBanner({ feedback }: { feedback: AnswerFeedback }) {
  const score = feedback.score ?? 0;
  const isPartial = score > 0 && score < 0.7;
  const variant = feedback.isCorrect ? "correct" : isPartial ? "partial" : "wrong";
  const styles = {
    correct: {
      bg: "bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-500/20",
      icon: <CheckCircle2 className="h-6 w-6 text-emerald-500" />,
      title: feedback.isCorrect ? "Correct" : `${Math.round(score * 100)}%`,
      titleColor: "text-emerald-700 dark:text-emerald-300",
    },
    partial: {
      bg: "bg-amber-50/50 dark:bg-amber-950/20 border-amber-500/20",
      icon: <CircleDot className="h-6 w-6 text-amber-500" />,
      title: `${Math.round(score * 100)}% — Partial`,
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
          <span className={cn("font-bold", styles.titleColor)}>
            {styles.title}
          </span>
          {feedback.explanation && (
            <p className="text-sm text-foreground/70 mt-1.5 leading-relaxed">
              {feedback.explanation}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
