"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2, RefreshCw } from "lucide-react";

import { useSessionV3, type SessionApiError } from "@/hooks/use-session-v3";
import { SessionStage } from "@/components/session/SessionStage";
import { MoodPicker } from "@/components/session/MoodPicker";
import { WarmupPrompt } from "@/components/session/WarmupPrompt";
import { GoalPreview } from "@/components/session/GoalPreview";
import { RestBeat } from "@/components/session/RestBeat";
import { RescueCard } from "@/components/session/RescueCard";
import { TeachBackRound } from "@/components/session/TeachBackRound";
import { ReflectionCard } from "@/components/session/ReflectionCard";
import { CalibrationNudgeBanner } from "@/components/session/CalibrationNudgeBanner";
import { PerQuestionLoop } from "@/components/path/per-question-loop";
import { transitions } from "@/lib/motion/transitions";
import type {
  AnswerFeedback,
  ReflectionData,
  SessionQuestionPublic,
  SessionStateV3,
} from "@/lib/types/session";
import type { JourneyBlock, SessionMood } from "@/lib/types/path";

/**
 * SessionStageOrchestrator — Phase 10e.6.
 *
 * The block-driven session shell. Replaces the legacy `SessionPlayer`
 * for sessions whose `sessionVersion === 3`. Wraps everything in
 * `SessionStage` (full-bleed shell, JourneyStrip at the bottom,
 * BlockTitle in the corner) and switches the centered content based
 * on the active block kind.
 *
 * Block routing:
 *   - anchor (block 0) — first time: intro choreography
 *     (MoodPicker → WarmupPrompt → GoalPreview → first question).
 *     Subsequent visits skip straight to questions.
 *   - review (block 2)  — PerQuestionLoop on review questions
 *   - stretch (block 4) — PerQuestionLoop on stretch questions
 *   - teach_back (block 1) — placeholder calm screen (P11 wires the
 *     real TeachBackRound)
 *   - rest (block 3)       — placeholder calm 30-sec screen (P11 wires
 *     RestBeat with breathing animation)
 *   - reflection (block 5) — placeholder reflection prompt (P12 wires
 *     the full RecapCard + MemoryApprovalCard)
 *   - complete            — calm "session done" card with link back
 *
 * The intro choreography state is local — once the student has picked
 * a mood (or skipped), we persist it via `submitIntroBeats` and don't
 * re-show the intro on this session even after a refresh (we read
 * `metadata.mood` to decide).
 */
export function SessionStageOrchestrator({
  sessionId,
  exitHref,
  onReflectionSubmitted,
}: {
  sessionId: string;
  exitHref: string;
  onReflectionSubmitted?: (data: ReflectionData) => void | Promise<void>;
}) {
  const router = useRouter();
  const session = useSessionV3(sessionId);
  const [feedback, setFeedback] = useState<AnswerFeedback | null>(null);
  const [nextError, setNextError] = useState<string | null>(null);
  // The just-answered question, frozen while feedback is on screen.
  // The session engine's `currentQuestion` advances to the next
  // unanswered row immediately on answer; without this snapshot the
  // UI would skip past the analysis card straight to the next prompt.
  const [answeredQuestion, setAnsweredQuestion] =
    useState<SessionQuestionPublic | null>(null);

  // Intro choreography state machine
  const [introStep, setIntroStep] = useState<
    "mood" | "warmup" | "goal" | "done" | null
  >(null);

  // Phase 11 P11/4 — RescueCard dismissal. Server-side rescueState
  // stays active until consecutiveWrong drops, but the user can
  // dismiss client-side and proceed to the next question. Reset
  // whenever the currentQuestion changes (so a fresh trigger after
  // another wrong answer re-shows the card).
  const [rescueDismissed, setRescueDismissed] = useState(false);
  const currentQuestionId = session.data?.currentQuestion?.id ?? null;
  // Reset child state when the parent's currentQuestionId changes. The
  // canonical React 19 alternative is a `key` prop on a child boundary,
  // but the rescue card is inline here — so this stays as a documented
  // "props-change-reset" effect.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRescueDismissed(false);
  }, [currentQuestionId]);

  // Drive intro state from session metadata once it's loaded. If the
  // student already picked a mood, skip the intro entirely.
  const data = session.data;
  if (
    data &&
    introStep === null &&
    data.currentBlockIndex === 0 &&
    !data.metadata?.mood
  ) {
    setIntroStep("mood");
  } else if (data && introStep === null) {
    setIntroStep("done");
  }

  const handleMood = useCallback(
    async (mood: SessionMood) => {
      await session.submitIntroBeats.mutateAsync({ mood }).catch(() => {});
      setIntroStep("warmup");
    },
    [session.submitIntroBeats],
  );

  const handleWarmup = useCallback(
    async (recallText: string) => {
      await session.submitIntroBeats
        .mutateAsync({ warmupRetrievalText: recallText })
        .catch(() => {});
      setIntroStep("goal");
    },
    [session.submitIntroBeats],
  );

  const handleBegin = useCallback(() => {
    setIntroStep("done");
  }, []);

  const handleAnswer = useCallback(
    async (answer: {
      questionId: string;
      selectedIndex?: number;
      text?: string;
      confidence: number;
      timeMs: number;
    }) => {
      // Snapshot the question being answered BEFORE the mutation
      // resolves — the mutation's onSuccess swaps queryData to the
      // next unanswered question, and we want the analysis card to
      // render against the question the student actually answered.
      // Set `answeredQuestion` BEFORE awaiting so the re-render
      // triggered by the mutation's setQueryData (which advances
      // currentQuestion) doesn't briefly flip displayQuestion to the
      // next question. That intermediate render would tear PerQuestionLoop's
      // question.id, fire its reset effect, clear analysisData, and
      // because analyzeFiredFor isn't reset the analyze fetch never
      // re-fires — leaving the student stuck on a green-highlighted
      // option with no card.
      const snapshot = data?.currentQuestion ?? null;
      if (snapshot) setAnsweredQuestion(snapshot);
      const result = await session.answerQuestion.mutateAsync(answer);
      setFeedback(result.feedback);
      return result.feedback;
    },
    [data, session.answerQuestion],
  );

  const handleNext = useCallback(async () => {
    setFeedback(null);
    setAnsweredQuestion(null);
    setNextError(null);

    // The v3 backend auto-stages the next question on the state. If
    // the current block is exhausted, advance to the next block.
    const work = async () => {
      if (
        data &&
        data.questionsAnsweredInCurrentBlock + 1 >=
          data.blocks[data.currentBlockIndex].questionCount &&
        data.blocks[data.currentBlockIndex].questionCount > 0
      ) {
        await session.advanceBlock.mutateAsync();
      }
      // Force a refetch to pick up the next staged question. Awaited
      // so a refetch failure surfaces as a retry card rather than a
      // silent stall on the "preparing your next question" loader.
      await session.refetch?.();
    };

    // 15s ceiling: even if the mutation/refetch resolves but the new
    // block's first question isn't yet readable (DB replica lag,
    // background generation), surface the retry card instead of an
    // indefinite spinner.
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("timeout")), 15_000),
    );

    try {
      await Promise.race([work(), timeout]);
    } catch (err) {
      const isTimeout =
        err instanceof Error && err.message === "timeout";
      setNextError(
        isTimeout
          ? "Took longer than expected to load the next question."
          : "Couldn't load the next question.",
      );
    }
  }, [data, session]);

  const handleRetryNext = useCallback(() => {
    void handleNext();
  }, [handleNext]);

  const handleAdvanceFromCalm = useCallback(async () => {
    setNextError(null);
    try {
      await session.advanceBlock.mutateAsync();
    } catch {
      setNextError("Couldn't load the next step.");
    }
  }, [session.advanceBlock]);

  const handleExit = useCallback(() => {
    if (
      typeof window !== "undefined" &&
      window.confirm("Save progress and exit? You can resume this session later.")
    ) {
      router.push(exitHref);
    }
  }, [router, exitHref]);

  // Surface session-load errors with a retry — previously a failed
  // /v3/[id] left the orchestrator in an indefinite loading state.
  if (session.isError && session.error) {
    return (
      <SessionLoadErrorCard
        error={session.error}
        onRetry={() => session.refetch()}
        exitHref={exitHref}
      />
    );
  }

  if (session.isLoading || !data) {
    return <SessionLoadingCard onRetry={() => session.refetch()} exitHref={exitHref} />;
  }

  if (data.complete) {
    return <SessionCompleteCard exitHref={exitHref} />;
  }

  const currentBlock = data.blocks[data.currentBlockIndex];

  return (
    <SessionStage
      blocks={data.blocks}
      currentBlockIndex={data.currentBlockIndex}
      questionsAnsweredInCurrentBlock={data.questionsAnsweredInCurrentBlock}
      topRight={
        <button
          type="button"
          onClick={handleExit}
          aria-label="Save and exit"
          className="text-ink-muted text-xs font-semibold uppercase tracking-widest transition-colors hover:text-ink"
        >
          ✕
        </button>
      }
    >
      <AnimatePresence mode="wait">
        {/* Intro choreography (anchor block, first time only) */}
        {introStep === "mood" && (
          <motion.div
            key="intro-mood"
            {...transitions.pageBreathIn}
            className="mx-auto max-w-md"
          >
            <p className="mb-6 text-center text-[var(--type-h2)] font-semibold tracking-tight text-ink">
              How are you arriving?
            </p>
            <MoodPicker onPick={handleMood} />
          </motion.div>
        )}

        {introStep === "warmup" && (
          <motion.div
            key="intro-warmup"
            {...transitions.pageBreathIn}
            className="mx-auto max-w-xl"
          >
            <WarmupPrompt
              promptText={`What do you remember about ${data.topicName}?`}
              onContinue={handleWarmup}
            />
          </motion.div>
        )}

        {introStep === "goal" && (
          <motion.div
            key="intro-goal"
            {...transitions.pageBreathIn}
            className="mx-auto max-w-md"
          >
            <GoalPreview
              conceptName={data.topicName}
              estimatedMinutes={
                data.blocks.reduce((sum, b) => sum + b.estimatedMinutes, 0) || 25
              }
              questionCount={data.blocks.reduce(
                (sum, b) => sum + b.questionCount,
                0,
              )}
              hasTeachBack={data.blocks.some((b) => b.kind === "teach_back")}
              onBegin={handleBegin}
            />
          </motion.div>
        )}

        {/* Phase 11 P11/4 — RescueCard takes precedence when the
            student has missed 2+ in a row. Server populates rescueState
            from consecutiveWrong; client-side dismiss flag resets on
            the next question (so re-trigger works on a fresh streak). */}
        {introStep === "done" &&
          data.rescueState?.active &&
          !rescueDismissed && (
            <RescueCard
              key={`rescue-${data.rescueState.triggerQuestionId}`}
              sessionId={sessionId}
              rescueState={data.rescueState}
              onContinue={() => setRescueDismissed(true)}
            />
          )}

        {/* Block content (intro done, no active rescue) */}
        {introStep === "done" &&
          currentBlock &&
          (!data.rescueState?.active || rescueDismissed) && (
            <div
              key={`block-wrap-${data.currentBlockIndex}`}
              className="space-y-4"
            >
              {/* Phase 11 P11/5 — confidence-vs-accuracy nudge.
                  Renders above the question loop on the answer
                  milestones (5/10/15/...). Decorative; never blocks. */}
              <CalibrationNudgeBanner
                sessionId={sessionId}
                questionsAnsweredTotal={data.totalQuestionsAnswered}
              />
              <BlockContent
                key={`block-${data.currentBlockIndex}`}
                block={currentBlock}
                sessionId={sessionId}
                data={data}
                feedback={feedback}
                answeredQuestion={answeredQuestion}
                onAnswer={handleAnswer}
                onNext={handleNext}
                onAdvanceFromCalm={handleAdvanceFromCalm}
                isSubmitting={session.answerQuestion.isPending}
                onReflectionSubmitted={onReflectionSubmitted}
                nextError={nextError}
                onRetryNext={handleRetryNext}
              />
            </div>
          )}
      </AnimatePresence>
    </SessionStage>
  );
}

// ─── Per-block content router ─────────────────────────────────────

function BlockContent({
  block,
  sessionId,
  data,
  feedback,
  answeredQuestion,
  onAnswer,
  onNext,
  onAdvanceFromCalm,
  isSubmitting,
  onReflectionSubmitted: _onReflectionSubmitted,
  nextError,
  onRetryNext,
}: {
  block: JourneyBlock;
  sessionId: string;
  data: SessionStateV3;
  feedback: AnswerFeedback | null;
  answeredQuestion: SessionQuestionPublic | null;
  onAnswer: (answer: {
    questionId: string;
    selectedIndex?: number;
    text?: string;
    confidence: number;
    timeMs: number;
  }) => Promise<AnswerFeedback>;
  onNext: () => void;
  onAdvanceFromCalm: () => Promise<void>;
  isSubmitting: boolean;
  onReflectionSubmitted?: (data: ReflectionData) => void | Promise<void>;
  nextError: string | null;
  onRetryNext: () => void;
}) {
  // Doing blocks render the per-question loop. While feedback is on
  // screen we render the *answered* question (snapshot) so the analysis
  // card has a stable host — the engine has already moved currentQuestion
  // to the next unanswered row server-side.
  if (block.kind === "anchor" || block.kind === "review" || block.kind === "stretch") {
    const displayQuestion =
      feedback && answeredQuestion ? answeredQuestion : data.currentQuestion;
    if (!displayQuestion) {
      if (nextError) {
        return (
          <div className="flex h-[40vh] items-center justify-center">
            <div className="space-y-4 text-center">
              <p className="text-sm text-ink">{nextError}</p>
              <button
                type="button"
                onClick={onRetryNext}
                className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-muted"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Tap to retry
              </button>
            </div>
          </div>
        );
      }
      return <PreparingNextQuestion onRetry={onRetryNext} />;
    }
    return (
      <PerQuestionLoop
        sessionId={sessionId}
        question={displayQuestion}
        phase={displayQuestion.phase}
        onAnswer={onAnswer}
        feedback={feedback}
        onNext={onNext}
        isSubmitting={isSubmitting}
      />
    );
  }

  // Phase 11 — TeachBackRound + RestBeat shipped. Reflection still
  // a calm placeholder until P12 wires the full RecapCard +
  // MemoryApprovalCard + TomorrowPreview.
  if (block.kind === "teach_back") {
    return (
      <TeachBackRound
        sessionId={sessionId}
        conceptName={data.topicName}
        onContinue={onAdvanceFromCalm}
      />
    );
  }
  if (block.kind === "rest") {
    return <RestBeat onContinue={onAdvanceFromCalm} />;
  }
  if (block.kind === "reflection") {
    return (
      <ReflectionCard
        sessionId={sessionId}
        topicName={data.topicName}
        onContinue={onAdvanceFromCalm}
      />
    );
  }
  return null;
}

function CalmPlaceholder({
  title,
  body,
  ctaLabel,
  onContinue,
}: {
  title: string;
  body: string;
  ctaLabel: string;
  onContinue: () => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  return (
    <motion.div {...transitions.pageBreathIn} className="mx-auto max-w-lg text-center">
      <p className="mb-3 text-[var(--type-h2)] font-semibold tracking-tight text-ink">
        {title}
      </p>
      <p className="mb-8 text-[var(--type-body)] leading-relaxed text-ink-muted">
        {body}
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          try {
            await onContinue();
          } finally {
            setPending(false);
          }
        }}
        className="inline-flex items-center gap-2 rounded-pill bg-momentum px-5 py-3 text-sm font-bold text-white shadow-[var(--depth-1)] transition-all duration-150 ease-snap hover:bg-momentum-deep disabled:pointer-events-none disabled:opacity-50"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : ctaLabel}
      </button>
    </motion.div>
  );
}

/**
 * Shown while waiting for the next question inside a doing block. If
 * the data hasn't arrived after 10s, switches to an inline retry
 * affordance — previously this state spun forever when the engine
 * silently failed to generate questions.
 */
function PreparingNextQuestion({ onRetry }: { onRetry: () => void }) {
  const [showRetry, setShowRetry] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setShowRetry(true), 10_000);
    return () => clearTimeout(id);
  }, []);
  if (showRetry) {
    return (
      <div className="flex h-[40vh] items-center justify-center">
        <div className="space-y-4 text-center">
          <p className="text-sm text-ink">
            This is taking longer than expected.
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-muted"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Tap to retry
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex h-[40vh] items-center justify-center">
      <div className="space-y-3 text-center">
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-momentum" />
        <p className="text-sm text-ink-muted">
          Atlas is preparing your next question…
        </p>
      </div>
    </div>
  );
}

/**
 * Initial-load spinner with a 10s escape hatch — previously this
 * state hung indefinitely if the v3/[id] route stalled or returned
 * without a current question.
 */
function SessionLoadingCard({
  onRetry,
  exitHref,
}: {
  onRetry: () => void;
  exitHref: string;
}) {
  const [showRetry, setShowRetry] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setShowRetry(true), 10_000);
    return () => clearTimeout(id);
  }, []);
  if (showRetry) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="space-y-4 text-center">
          <p className="text-sm text-ink">
            Loading the session is taking longer than expected.
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-muted"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Tap to retry
            </button>
            <a
              href={exitHref}
              className="text-sm font-semibold text-ink-muted underline-offset-4 hover:underline"
            >
              Back to Path
            </a>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="flex h-[60vh] items-center justify-center">
      <div className="space-y-3 text-center">
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-momentum" />
        <p className="text-sm text-ink-muted">Loading your session…</p>
      </div>
    </div>
  );
}

/**
 * Renders a typed session-load error with copy that matches the
 * error code. Generation failures get a "tap to retry" framing;
 * not-found / forbidden / version-mismatch get a "back to Path" exit.
 */
function SessionLoadErrorCard({
  error,
  onRetry,
  exitHref,
}: {
  error: SessionApiError;
  onRetry: () => void;
  exitHref: string;
}) {
  const isRetryable =
    error.code === "SESSION_GENERATION_FAILED" ||
    error.code === "INTERNAL" ||
    error.code === "UNKNOWN";
  const heading = isRetryable
    ? "Atlas couldn't load this session"
    : "We can't open this session";
  const body = error.message || "Something went wrong.";
  return (
    <div className="mx-auto flex h-[60vh] max-w-md flex-col items-center justify-center text-center">
      <p className="mb-3 text-[var(--type-h2)] font-semibold tracking-tight text-ink">
        {heading}
      </p>
      <p className="mb-6 text-sm leading-relaxed text-ink-muted">{body}</p>
      <div className="flex items-center justify-center gap-3">
        {isRetryable && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-muted"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Tap to retry
          </button>
        )}
        <a
          href={exitHref}
          className="text-sm font-semibold text-ink-muted underline-offset-4 hover:underline"
        >
          Back to Path
        </a>
      </div>
    </div>
  );
}

function SessionCompleteCard({ exitHref }: { exitHref: string }) {
  return (
    <div className="mx-auto flex h-[60vh] max-w-md flex-col items-center justify-center text-center">
      <p className="mb-3 text-[var(--type-h1)] font-semibold tracking-tight text-ink">
        You did it.
      </p>
      <p className="mb-6 text-sm leading-relaxed text-ink-muted">
        Session complete. Head back to your Path — Atlas will surface what's
        next when you're ready.
      </p>
      <a
        href={exitHref}
        className="inline-flex items-center gap-2 rounded-pill border border-border bg-card px-5 py-2.5 text-sm font-semibold text-ink hover:bg-surface-warm"
      >
        Back to Path
      </a>
    </div>
  );
}
