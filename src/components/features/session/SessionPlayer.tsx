"use client";

/**
 * @deprecated Phase 10e.7 — Legacy phase-machine session player.
 *
 * For new sessions (sessionVersion === 3), use
 * `<SessionStageOrchestrator>` instead. The page route at
 * /student/courses/[courseId]/mastery-path/session/[sessionId]/page.tsx
 * detects the session version and renders the appropriate component.
 *
 * This player is retained ONLY so in-progress legacy sessions
 * (sessionVersion 1 or 2) can complete via the old WARMUP/LEARN/TEACH/
 * RESCUE/REFLECTION phase machinery. It will be deleted once the
 * pilot's legacy sessions have all finished (~7-day soak window).
 */

import { useState, useCallback, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2, Sparkles } from "lucide-react";
import { useSession } from "@/hooks/use-session";
import { SessionTopBar } from "@/components/features/session/session-top-bar";
import { SessionAffordancesBar } from "@/components/features/session/SessionAffordancesBar";
import { LearnPhase } from "@/components/features/session/learn-phase";
import { TeachPhase } from "@/components/features/session/teach-phase";
import { QuestionPhase } from "@/components/features/session/question-phase";
import { RepairPreamble } from "@/components/features/session/repair-phase";
import { WarmupPhase } from "@/components/features/session/warmup-phase";
import { RescuePhase } from "@/components/features/session/rescue-phase";
import { ReflectionPhase } from "@/components/features/session/reflection-phase";
import { SessionComplete } from "@/components/features/session/session-complete";
import { AnsweredQuestionCard } from "@/components/features/session/answered-question-card";
import type {
  AnswerFeedback,
  AnsweredQuestion,
  ReflectionData,
} from "@/lib/types/session";

const QUESTION_PHASES = [
  "QUICK_CHECK", "PRACTICE", "REPAIR", "MASTERY_CHECK",
  "WARMUP", "GUIDED_PRACTICE", "MIXED_CHALLENGE", "BOSS_CHECK", "RESCUE",
];

interface Props {
  sessionId: string;
  exitHref: string;
  topChrome?: React.ReactNode;
  onReflectionSubmitted?: (data: ReflectionData) => void | Promise<void>;
}

export function SessionPlayer({ sessionId, exitHref, topChrome, onReflectionSubmitted }: Props) {
  const router = useRouter();
  const session = useSession(sessionId);

  const [answeredQuestions, setAnsweredQuestions] = useState<AnsweredQuestion[]>([]);
  const [feedback, setFeedback] = useState<AnswerFeedback | null>(null);
  const [showRepairPreamble, setShowRepairPreamble] = useState(false);
  const [repairExplanation, setRepairExplanation] = useState<string>();

  const lastAnswerRef = useRef<{
    selectedIndex?: number;
    textAnswer?: string;
    confidence: number;
  } | null>(null);

  const [startedAt] = useState(() => Date.now());
  const activeQuestionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (answeredQuestions.length > 0 && activeQuestionRef.current) {
      const timer = setTimeout(() => {
        activeQuestionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [answeredQuestions.length]);

  const handleExit = useCallback(() => {
    if (confirm("Save progress and exit? You can resume this session later.")) {
      router.push(exitHref);
    }
  }, [router, exitHref]);

  const handleAnswer = useCallback(
    async (answer: Parameters<typeof session.answerQuestion.mutateAsync>[0]) => {
      lastAnswerRef.current = {
        selectedIndex: answer.selectedIndex,
        textAnswer: answer.text,
        confidence: answer.confidence,
      };

      const result = await session.answerQuestion.mutateAsync(answer);
      setFeedback(result);

      if (result.nextPhase === "REPAIR" && result.repairExplanation) {
        setRepairExplanation(result.repairExplanation);
        setShowRepairPreamble(true);
      }

      if (result.nextPhase === "COMPLETE") {
        await session.completeSession.mutateAsync();
      }

      return result;
    },
    [session.answerQuestion, session.completeSession],
  );

  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const handleNext = useCallback(() => {
    const state = session.data;
    if (state?.currentQuestion && feedback) {
      const entry: AnsweredQuestion = {
        question: state.currentQuestion,
        feedback,
        selectedIndex: lastAnswerRef.current?.selectedIndex,
        textAnswer: lastAnswerRef.current?.textAnswer,
        confidence: lastAnswerRef.current?.confidence ?? 3,
      };
      setAnsweredQuestions((prev) => [...prev, entry]);
    }

    setFeedback(null);
    setShowRepairPreamble(false);
    lastAnswerRef.current = null;
    session.promoteNextQuestion();
  }, [feedback, session.data, session.promoteNextQuestion]);

  const handleAdvanceFromLearn = useCallback(async () => {
    await session.advanceFromLearn.mutateAsync();
  }, [session.advanceFromLearn]);

  const handleExplainSimpler = useCallback(async () => {
    return session.explain.mutateAsync("simpler");
  }, [session.explain]);

  const handleShowFromNotes = useCallback(async () => {
    return session.explain.mutateAsync("from_notes");
  }, [session.explain]);

  const handleReflection = useCallback(
    async (data: ReflectionData) => {
      await session.submitReflection.mutateAsync(data);
      await session.completeSession.mutateAsync();
      if (onReflectionSubmitted) {
        try {
          await onReflectionSubmitted(data);
        } catch {
          // Reflection-side hooks are best-effort; don't block session completion.
        }
      }
    },
    [session.submitReflection, session.completeSession, onReflectionSubmitted],
  );

  if (session.isLoading || !session.data) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="text-center space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
          <p className="text-sm text-muted-foreground">Loading session...</p>
        </div>
      </div>
    );
  }

  const state = session.data;

  return (
    <div className="flex min-h-screen flex-col">
      <SessionTopBar
        topicName={state.topicName}
        progress={feedback?.progress ?? state.progress}
        startedAt={startedAt}
        onExit={handleExit}
      />

      <SessionAffordancesBar
        sessionId={sessionId}
        currentPhase={state.currentPhase}
      />

      {topChrome && (
        <div className="mx-auto w-full max-w-2xl px-4 pt-4 sm:px-6">
          {topChrome}
        </div>
      )}

      {/* Phase 2 — Director's reasoning ribbon. Shown when the in-session
          decision engine fired an intervention on the last answer. Soft,
          non-blocking; fades out on the next mutation. */}
      <DirectorRibbon intervention={state._directorIntervention} />

      <div className="flex-1">
        <AnimatePresence mode="wait">
          {state.currentPhase === "WARMUP" && state.currentQuestion && (
            <motion.div
              key="warmup-intro"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mx-auto max-w-2xl px-4 pt-6 sm:px-6"
            >
              <WarmupPhase summary={state.warmupSummary ?? ""} />
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          {state.currentPhase === "TEACH" && (state.teachContent || state.learnContent) && (
            <TeachPhase
              key="teach"
              content={state.teachContent ?? state.learnContent!}
              topicName={state.topicName}
              onReady={handleAdvanceFromLearn}
              onExplainSimpler={handleExplainSimpler}
              onShowFromNotes={handleShowFromNotes}
              isAdvancing={session.advanceFromLearn.isPending}
            />
          )}
          {state.currentPhase === "LEARN" && state.learnContent && (
            <LearnPhase
              key="learn"
              content={state.learnContent}
              topicName={state.topicName}
              onReady={handleAdvanceFromLearn}
              onExplainSimpler={handleExplainSimpler}
              onShowFromNotes={handleShowFromNotes}
              isAdvancing={session.advanceFromLearn.isPending}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {state.currentPhase === "RESCUE" && state.rescueContent && (
            <motion.div
              key="rescue-preamble"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mx-auto max-w-2xl px-4 pt-6 sm:px-6"
            >
              <RescuePhase
                content={state.rescueContent}
                topicName={state.topicName}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {answeredQuestions.length > 0 &&
          !["LEARN", "TEACH"].includes(state.currentPhase) && (
            <div className="mx-auto max-w-2xl px-4 pt-6 sm:px-6 space-y-2">
              {answeredQuestions.map((entry, i) => {
                const prevPhase =
                  i > 0 ? answeredQuestions[i - 1].question.phase : null;
                const showPhaseDivider =
                  prevPhase !== null && prevPhase !== entry.question.phase;

                return (
                  <div key={entry.question.id}>
                    {showPhaseDivider && (
                      <div className="flex items-center gap-3 py-2">
                        <div className="h-px flex-1 bg-border" />
                        <span className="text-[10px] font-semibold uppercase text-muted-foreground tracking-wider">
                          {entry.question.phase.replace(/_/g, " ")}
                        </span>
                        <div className="h-px flex-1 bg-border" />
                      </div>
                    )}
                    <AnsweredQuestionCard entry={entry} index={i} />
                  </div>
                );
              })}
            </div>
          )}

        <AnimatePresence>
          {showRepairPreamble && feedback && (
            <motion.div
              key="repair-preamble-inline"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
            >
              <RepairPreamble
                repairExplanation={repairExplanation}
                topicName={state.topicName}
              />
            </motion.div>
          )}
        </AnimatePresence>

        <div ref={activeQuestionRef}>
          <AnimatePresence mode="wait">
            {state.currentQuestion &&
              QUESTION_PHASES.includes(state.currentPhase) && (
                <QuestionPhase
                  key={state.currentQuestion.id}
                  sessionId={sessionId}
                  question={state.currentQuestion}
                  phase={state.currentQuestion.phase}
                  onAnswer={handleAnswer}
                  feedback={feedback}
                  onNext={handleNext}
                  isSubmitting={session.answerQuestion.isPending}
                />
              )}

            {!state.currentQuestion &&
              QUESTION_PHASES.includes(state.currentPhase) &&
              !showRepairPreamble && (
                <div
                  key="generating"
                  className="flex h-[50vh] items-center justify-center"
                >
                  <div className="text-center space-y-3">
                    <Loader2 className="h-6 w-6 animate-spin text-primary mx-auto" />
                    <p className="text-sm text-muted-foreground">
                      Preparing next questions...
                    </p>
                  </div>
                </div>
              )}
          </AnimatePresence>
        </div>

        <AnimatePresence>
          {state.currentPhase === "REFLECTION" && (
            <motion.div
              key="reflection"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="mx-auto max-w-2xl px-4 py-6 sm:px-6"
            >
              <ReflectionPhase
                topicName={state.topicName}
                prompts={state.reflectionPrompts ?? [
                  "What was the hardest part of this session?",
                  "Would you like to repeat this topic or move on?",
                  "How would you explain this concept to a classmate?",
                ]}
                onSubmit={handleReflection}
                isSubmitting={
                  session.submitReflection.isPending ||
                  session.completeSession.isPending
                }
                sessionId={sessionId}
              />
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {state.currentPhase === "COMPLETE" && state.result && (
            <SessionComplete
              key="complete"
              result={state.result}
              topicName={state.topicName}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/**
 * Phase 2 — Director's reasoning ribbon.
 *
 * Renders the one-line rationale streamed from the in-session decision
 * engine after the last answer. Three intervention kinds get distinct
 * tones (DEEPEN = celebratory, BRANCH_TO_PREREQ = soft, ABORT = warm).
 * Returns null when no intervention is active.
 */
function DirectorRibbon({
  intervention,
}: {
  intervention?: import("@/lib/types/session").DirectorIntervention | null;
}) {
  if (!intervention) return null;

  const tone =
    intervention.chosenPhase === "DEEPEN"
      ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-100"
      : intervention.chosenPhase === "ABORT"
        ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-100"
        : "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-100";

  return (
    <motion.div
      key={`director-ribbon-${intervention.chosenPhase}-${intervention.reasoningLine}`}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.24 }}
      data-testid="director-ribbon"
      className="mx-auto w-full max-w-2xl px-4 pt-3 sm:px-6"
    >
      <div
        role="status"
        aria-live="polite"
        className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${tone}`}
      >
        <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p className="leading-snug">{intervention.reasoningLine}</p>
      </div>
    </motion.div>
  );
}
