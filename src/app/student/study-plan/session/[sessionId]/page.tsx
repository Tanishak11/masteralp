"use client";

import { use, useState, useCallback, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { useSession } from "@/hooks/use-session";
import { SessionTopBar } from "@/components/features/session/session-top-bar";
import { LearnPhase } from "@/components/features/session/learn-phase";
import { TeachPhase } from "@/components/features/session/teach-phase";
import { QuestionPhase } from "@/components/features/session/question-phase";
import { RepairPreamble } from "@/components/features/session/repair-phase";
import { WarmupPhase } from "@/components/features/session/warmup-phase";
import { RescuePhase } from "@/components/features/session/rescue-phase";
import { ReflectionPhase } from "@/components/features/session/reflection-phase";
import { SessionComplete } from "@/components/features/session/session-complete";
import { AnsweredQuestionCard } from "@/components/features/session/answered-question-card";
import type { AnswerFeedback, AnsweredQuestion, ReflectionData } from "@/lib/types/session";

/** All phases where a question is actively being answered. */
const QUESTION_PHASES = [
  "QUICK_CHECK", "PRACTICE", "REPAIR", "MASTERY_CHECK",       // v1
  "WARMUP", "GUIDED_PRACTICE", "MIXED_CHALLENGE", "BOSS_CHECK", "RESCUE", // v2
];

export default function SessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = use(params);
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

  // useState lazy initializer runs only on first mount, satisfying the
  // "no impure calls during render" rule while preserving stable identity.
  const [startedAt] = useState(() => Date.now());
  const activeQuestionRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to new question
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
      router.push("/student/study-plan");
    }
  }, [router]);

  const handleAnswer = useCallback(
    async (answer: Parameters<typeof session.answerQuestion.mutateAsync>[0]) => {
      lastAnswerRef.current = {
        selectedIndex: answer.selectedIndex,
        textAnswer: answer.text,
        confidence: answer.confidence,
      };

      const result = await session.answerQuestion.mutateAsync(answer);
      setFeedback(result);

      // Rescue mode (v2) or repair preamble (v1)
      if (result.nextPhase === "RESCUE" && result.rescueContent) {
        // Rescue content is stored on the session state, shown inline
      } else if (result.nextPhase === "REPAIR" && result.repairExplanation) {
        setRepairExplanation(result.repairExplanation);
        setShowRepairPreamble(true);
      }

      // Reflection phase — don't auto-complete, wait for reflection
      if (result.nextPhase === "REFLECTION") {
        // Session transitions to reflection, handled by the phase renderer
      }

      // Complete (v1 path)
      if (result.nextPhase === "COMPLETE") {
        await session.completeSession.mutateAsync();
      }

      return result;
    },
    [session.answerQuestion, session.completeSession],
  );

  // React Compiler can't always reason through this hook's dep graph since
  // `session` itself is a memo result. The useCallback is correct.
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
    },
    [session.submitReflection, session.completeSession],
  );

  // Loading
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
  const isV2 = (state.sessionVersion ?? 1) >= 2;

  return (
    <div className="flex min-h-screen flex-col">
      <SessionTopBar
        topicName={state.topicName}
        progress={feedback?.progress ?? state.progress}
        startedAt={startedAt}
        onExit={handleExit}
      />

      <div className="flex-1">
        {/* ── WARMUP phase intro (v2) ── */}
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

        {/* ── TEACH phase (v2) or LEARN phase (v1) ── */}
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

        {/* ── RESCUE phase preamble (v2) ── */}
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

        {/* ── Scrolling answer history ── */}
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

        {/* ── Repair preamble (v1 compat) ── */}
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

        {/* ── Active question ── */}
        <div ref={activeQuestionRef}>
          <AnimatePresence mode="wait">
            {state.currentQuestion &&
              QUESTION_PHASES.includes(state.currentPhase) && (
                <QuestionPhase
                  key={state.currentQuestion.id}
                  question={state.currentQuestion}
                  phase={state.currentQuestion.phase}
                  onAnswer={handleAnswer}
                  feedback={feedback}
                  onNext={handleNext}
                  isSubmitting={session.answerQuestion.isPending}
                />
              )}

            {/* Generating questions */}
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

        {/* ── REFLECTION phase (v2) ── */}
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
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── COMPLETE phase ── */}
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
