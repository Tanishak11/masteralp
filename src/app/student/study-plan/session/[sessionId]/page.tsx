"use client";

import { use, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence } from "framer-motion";
import { Loader2 } from "lucide-react";
import { useSession } from "@/hooks/use-session";
import { SessionTopBar } from "@/components/features/session/session-top-bar";
import { LearnPhase } from "@/components/features/session/learn-phase";
import { QuestionPhase } from "@/components/features/session/question-phase";
import { RepairPreamble } from "@/components/features/session/repair-phase";
import { SessionComplete } from "@/components/features/session/session-complete";
import type { AnswerFeedback } from "@/lib/types/session";

export default function SessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = use(params);
  const router = useRouter();
  const session = useSession(sessionId);
  const [feedback, setFeedback] = useState<AnswerFeedback | null>(null);
  const [showRepairPreamble, setShowRepairPreamble] = useState(false);
  const [repairExplanation, setRepairExplanation] = useState<string>();
  const startedAt = useRef(Date.now());

  const handleExit = useCallback(() => {
    if (confirm("Save progress and exit? You can resume this session later.")) {
      router.push("/student/study-plan");
    }
  }, [router]);

  const handleAnswer = useCallback(
    async (answer: Parameters<typeof session.answerQuestion.mutateAsync>[0]) => {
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
    setFeedback(null);
    setShowRepairPreamble(false);
    // React Query invalidation in the hook triggers a refetch
  }, []);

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
        progress={state.progress}
        startedAt={startedAt.current}
        onExit={handleExit}
      />

      <div className="flex-1">
        <AnimatePresence mode="wait">
          {/* LEARN phase */}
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

          {/* REPAIR preamble (shown briefly before repair questions) */}
          {showRepairPreamble && state.currentPhase === "REPAIR" && !state.currentQuestion && (
            <RepairPreamble
              key="repair-preamble"
              repairExplanation={repairExplanation}
              topicName={state.topicName}
            />
          )}

          {/* Question phases: QUICK_CHECK, PRACTICE, REPAIR, MASTERY_CHECK */}
          {state.currentQuestion &&
            ["QUICK_CHECK", "PRACTICE", "REPAIR", "MASTERY_CHECK"].includes(state.currentPhase) && (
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

          {/* COMPLETE phase */}
          {state.currentPhase === "COMPLETE" && state.result && (
            <SessionComplete
              key="complete"
              result={state.result}
              topicName={state.topicName}
            />
          )}

          {/* Generating questions state */}
          {!state.currentQuestion &&
            state.currentPhase !== "LEARN" &&
            state.currentPhase !== "COMPLETE" &&
            !showRepairPreamble && (
              <div key="generating" className="flex h-[50vh] items-center justify-center">
                <div className="text-center space-y-3">
                  <Loader2 className="h-6 w-6 animate-spin text-primary mx-auto" />
                  <p className="text-sm text-muted-foreground">Preparing next questions...</p>
                </div>
              </div>
            )}
        </AnimatePresence>
      </div>
    </div>
  );
}
