"use client";

import { use, useState, useCallback, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { useSession } from "@/hooks/use-session";
import { SessionTopBar } from "@/components/features/session/session-top-bar";
import { LearnPhase } from "@/components/features/session/learn-phase";
import { QuestionPhase } from "@/components/features/session/question-phase";
import { RepairPreamble } from "@/components/features/session/repair-phase";
import { SessionComplete } from "@/components/features/session/session-complete";
import { AnsweredQuestionCard } from "@/components/features/session/answered-question-card";
import type { AnswerFeedback, AnsweredQuestion } from "@/lib/types/session";

export default function SessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = use(params);
  const router = useRouter();
  const session = useSession(sessionId);

  // Answer history — persists answered questions with their feedback
  const [answeredQuestions, setAnsweredQuestions] = useState<AnsweredQuestion[]>([]);
  const [feedback, setFeedback] = useState<AnswerFeedback | null>(null);
  const [showRepairPreamble, setShowRepairPreamble] = useState(false);
  const [repairExplanation, setRepairExplanation] = useState<string>();

  // Track the user's current answer data for archiving to history
  const lastAnswerRef = useRef<{
    selectedIndex?: number;
    textAnswer?: string;
    confidence: number;
  } | null>(null);

  const startedAt = useRef(Date.now());
  const activeQuestionRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to the new question when history grows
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
      // Save the user's answer data so we can archive it to history later
      lastAnswerRef.current = {
        selectedIndex: answer.selectedIndex,
        textAnswer: answer.text,
        confidence: answer.confidence,
      };

      const result = await session.answerQuestion.mutateAsync(answer);
      setFeedback(result);

      // If moving to repair phase, show preamble first
      if (result.nextPhase === "REPAIR" && result.repairExplanation) {
        setRepairExplanation(result.repairExplanation);
        setShowRepairPreamble(true);
      }

      // If session complete, auto-complete
      if (result.nextPhase === "COMPLETE") {
        await session.completeSession.mutateAsync();
      }

      return result;
    },
    [session.answerQuestion, session.completeSession],
  );

  const handleNext = useCallback(() => {
    // Archive the current question + feedback to history BEFORE advancing.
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

    // Clear feedback state FIRST, then promote the staged next question
    // into currentQuestion. This is the two-phase transition that prevents
    // the old bug: feedback was visible while currentQuestion had already
    // been overwritten by the optimistic cache update.
    setFeedback(null);
    setShowRepairPreamble(false);
    lastAnswerRef.current = null;

    // Promote _pendingNext → currentQuestion (set by the hook on answer success).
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

  // Loading state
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
        startedAt={startedAt.current}
        onExit={handleExit}
      />

      <div className="flex-1">
        {/* ── LEARN phase ── */}
        <AnimatePresence mode="wait">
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

        {/* ── Scrolling answer history ── */}
        {answeredQuestions.length > 0 && state.currentPhase !== "LEARN" && (
          <div className="mx-auto max-w-2xl px-4 pt-6 sm:px-6 space-y-2">
            {answeredQuestions.map((entry, i) => {
              // Show phase divider when the phase changes between questions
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
                        {entry.question.phase.replace("_", " ")}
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

        {/* ── Repair preamble (inline between history and active question) ── */}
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

        {/* ── Active question (with scroll anchor) ── */}
        <div ref={activeQuestionRef}>
          <AnimatePresence mode="wait">
            {state.currentQuestion &&
              ["QUICK_CHECK", "PRACTICE", "REPAIR", "MASTERY_CHECK"].includes(
                state.currentPhase,
              ) && (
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

            {/* Generating questions state */}
            {!state.currentQuestion &&
              state.currentPhase !== "LEARN" &&
              state.currentPhase !== "COMPLETE" &&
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
