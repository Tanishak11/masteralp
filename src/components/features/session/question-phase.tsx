"use client";

import type {
  SessionQuestionPublic,
  AnswerFeedback,
  QuestionPhase,
} from "@/lib/types/session";
import type { ExtendedAnswer } from "@/lib/types/sandbox";
import { ExtendedQuestion } from "./extended/ExtendedQuestion";
import { PerQuestionLoop } from "@/components/path/per-question-loop";

/**
 * QuestionPhase — dispatcher.
 *
 * Phase 10e.7: the legacy `LegacyQuestionPhase` (with its own inline
 * `FeedbackBanner`, lucide icon set, and `ConfidenceSlider` rendering)
 * was deleted in favor of the Path 100× `<PerQuestionLoop>` for all
 * non-extended questions. Phase 18's `<ExtendedQuestion>` (code/math/
 * proof/open-response-rubric) keeps its own renderer flow.
 *
 * This file is now thin — just the type contract + the two-way
 * dispatcher. The full per-question UX lives in
 * `src/components/path/per-question-loop/PerQuestionLoop.tsx`.
 */

interface QuestionPhaseProps {
  /** Threaded down to PerQuestionLoop for the retry / worked-example /
   *  hint mutations against /api/mastery-path/session/[sessionId]/* routes. */
  sessionId: string;
  question: SessionQuestionPublic;
  phase: QuestionPhase;
  onAnswer: (answer: {
    questionId: string;
    selectedIndex?: number;
    text?: string;
    /** Phase 18 — extended-type discriminated answer payload. Set by
     *  the per-type editors when `question.extendedType` is non-null. */
    extendedAnswer?: ExtendedAnswer;
    confidence: number;
    timeMs: number;
  }) => Promise<AnswerFeedback>;
  feedback: AnswerFeedback | null;
  onNext: () => void;
  isSubmitting: boolean;
}

export function QuestionPhase(props: QuestionPhaseProps) {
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

  return (
    <PerQuestionLoop
      sessionId={props.sessionId}
      question={props.question}
      phase={props.phase}
      onAnswer={(args) =>
        props.onAnswer({
          questionId: args.questionId,
          selectedIndex: args.selectedIndex,
          text: args.text,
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
