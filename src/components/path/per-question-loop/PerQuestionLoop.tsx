"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence, LayoutGroup } from "framer-motion";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ConfidenceSlider } from "@/components/features/session/confidence-slider";
import { useSession } from "@/hooks/use-session";
import {
  AnalysisCard,
  type AttemptStrategyChoice,
} from "@/components/path/analysis-card";
import { HintProgression } from "./HintProgression";
import { PedagogueRibbon } from "./PedagogueRibbon";
import { OnARollIndicator } from "./OnARollIndicator";
import { transitions } from "@/lib/motion/transitions";
import type {
  AnswerFeedback,
  QuestionPhase,
  SessionQuestionPublic,
} from "@/lib/types/session";
import type { AnalysisCardData, AnalysisSection } from "@/lib/types/path";

/**
 * PerQuestionLoop — Phase 10 (Path 100×).
 *
 * Replaces the legacy `LegacyQuestionPhase` per-question UX. The flow:
 *
 *   Prompt + answer cell  →  ConfidenceSlider  →  Submit
 *      → answer endpoint (legacy onAnswer)  ⟶  AnswerFeedback
 *      → POST /api/mastery-path/session/analyze
 *      → AnalysisCard streams in (5 council agents in parallel)
 *      → Wrong: AttemptStrategyFooter (Try again / Show me how / Skip)
 *      → "Got it ›" advances via legacy onNext
 *
 * Why the surgical wrap:
 *   The full plan calls for SessionStage + journey + per-Q loop as one
 *   piece. P10 ships the *per-Q* slice into the existing SessionPlayer
 *   so the rest of the session (warmup, learn/teach, rescue, reflect)
 *   keeps working unchanged. The full SessionStage rewrite is a
 *   later phase that depends on a new session-orchestrator backend.
 *
 * Drop-in props match the legacy QuestionPhase contract.
 */

type RenderMode = "tf" | "options" | "text";

interface Props {
  /** Phase 10e — needed for retry / worked-example mutations against
   *  /api/mastery-path/session/[sessionId]/* routes. */
  sessionId: string;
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

export function PerQuestionLoop({
  sessionId,
  question,
  onAnswer,
  feedback,
  onNext,
  isSubmitting,
}: Props) {
  const session = useSession(sessionId);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [textAnswer, setTextAnswer] = useState("");
  const [confidence, setConfidence] = useState(3);
  const [startTime] = useState(() => Date.now());

  // Analysis Card state — owned here, fetched once feedback arrives.
  const [analysisData, setAnalysisData] = useState<AnalysisCardData | null>(null);
  const [analyzeLoading, setAnalyzeLoading] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  // Phase 10e.5 — worked-example payload (rendered above the attempt
  // strategy footer when "Show me how" is tapped on a wrong answer).
  const [workedExample, setWorkedExample] =
    useState<AnalysisSection | null>(null);
  const [workedExampleLoading, setWorkedExampleLoading] = useState(false);

  // Track which question we've requested analysis for so a parent
  // re-render with the same feedback object doesn't re-fire the call.
  const analyzeFiredFor = useRef<string | null>(null);

  // The id of the question the student JUST submitted on. After the
  // answer mutation resolves, the parent's `currentQuestion` advances
  // to the *next* unanswered question — but the analyze fetch needs
  // the previous one (the one we have feedback for). Captured at
  // submit time so the race doesn't drop us into the next question's
  // unanswered state (which would 409 with "question not yet
  // answered").
  const answeredQuestionIdRef = useRef<string | null>(null);

  const renderMode: RenderMode = resolveRenderMode(question);
  const canSubmit =
    renderMode === "text"
      ? textAnswer.trim().length > 0
      : selectedIndex !== null;

  const handleSubmit = useCallback(async () => {
    const timeMs = Date.now() - startTime;
    answeredQuestionIdRef.current = question.id;
    await onAnswer({
      questionId: question.id,
      selectedIndex: selectedIndex ?? undefined,
      text: renderMode === "text" ? textAnswer : undefined,
      confidence,
      timeMs,
    });
  }, [confidence, onAnswer, question.id, renderMode, selectedIndex, startTime, textAnswer]);

  // Once feedback arrives, open an SSE stream to the analyze route.
  // Each section appears the moment its agent resolves — header
  // first, then Why, Tip, etc. The card data accumulates partial
  // sections as events arrive. Phase 10e.3.
  useEffect(() => {
    if (!feedback) return;
    // Use the question id we captured at submit. After answer the
    // session state's currentQuestion advances to the next unanswered
    // question, so `question.id` may already point at the new one.
    const answeredId = answeredQuestionIdRef.current ?? question.id;
    if (analyzeFiredFor.current === answeredId) return;
    analyzeFiredFor.current = answeredId;

    const abortController = new AbortController();
    setAnalyzeLoading(true);
    setAnalyzeError(null);
    setAnalysisData(null);

    (async () => {
      try {
        const r = await fetch("/api/mastery-path/session/analyze", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "text/event-stream",
          },
          body: JSON.stringify({ sessionQuestionId: answeredId }),
          signal: abortController.signal,
        });
        if (!r.ok) {
          const text = await r.text();
          throw new Error(`status ${r.status}: ${text.slice(0, 160)}`);
        }
        if (!r.body) throw new Error("no response body");

        const reader = r.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const frames = buf.split("\n\n");
          buf = frames.pop() ?? "";
          for (const frame of frames) {
            const lines = frame.split("\n");
            let event = "";
            let dataLine = "";
            for (const line of lines) {
              if (line.startsWith("event: ")) event = line.slice(7);
              else if (line.startsWith("data: ")) dataLine = line.slice(6);
            }
            if (!event || !dataLine) continue;
            let parsed: unknown;
            try {
              parsed = JSON.parse(dataLine);
            } catch {
              continue;
            }
            applyStreamEvent(event, parsed, setAnalysisData, setAnalyzeError);
          }
        }
      } catch (err) {
        if (abortController.signal.aborted) return;
        setAnalyzeError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!abortController.signal.aborted) setAnalyzeLoading(false);
      }
    })();

    return () => {
      abortController.abort();
    };
  }, [feedback, question.id]);

  // Reset transient state when the question changes (next-question
  // promotion). Also reset `analyzeFiredFor` — otherwise a brief
  // question.id flicker (e.g., the orchestrator's mutation race) clears
  // analysisData here but leaves analyzeFiredFor pointed at the old
  // question, which makes the analyze useEffect early-return and never
  // re-fire the fetch. The student then sees feedback but no card.
  useEffect(() => {
    setSelectedIndex(null);
    setTextAnswer("");
    setConfidence(3);
    setAnalysisData(null);
    setAnalyzeLoading(false);
    setAnalyzeError(null);
    setWorkedExample(null);
    setWorkedExampleLoading(false);
    answeredQuestionIdRef.current = null;
    analyzeFiredFor.current = null;
  }, [question.id]);

  const handleAttemptStrategy = useCallback(
    async (choice: AttemptStrategyChoice) => {
      // Phase 10e.5 — wired to the new mutations from P10e.2.
      switch (choice) {
        case "skip":
          onNext();
          return;
        case "try_again":
          // Clear the question's answer fields server-side, then refresh
          // session state so PerQuestionLoop re-renders with the prompt
          // un-answered. Local feedback clears on the parent's next-tick.
          await session.retryQuestion
            .mutateAsync({ sessionQuestionId: question.id })
            .catch(() => {
              // surface error inline; non-fatal
              setAnalyzeError("Couldn't reset the question — try again?");
            });
          // Reset local state so the user can re-answer.
          setSelectedIndex(null);
          setTextAnswer("");
          setConfidence(3);
          setAnalysisData(null);
          setWorkedExample(null);
          analyzeFiredFor.current = null;
          return;
        case "show_how":
          if (workedExampleLoading || workedExample) return;
          setWorkedExampleLoading(true);
          try {
            const res = await session.requestWorkedExample.mutateAsync({
              sessionQuestionId: question.id,
            });
            setWorkedExample(res.workedExample);
          } catch {
            setAnalyzeError("Couldn't fetch a worked example — try again?");
          } finally {
            setWorkedExampleLoading(false);
          }
          return;
        case "explain":
          // No-op: the Analysis Card is already showing the explanation.
          // Caller may scroll to the top of the card; we don't manage
          // that here.
          return;
      }
    },
    [onNext, question.id, session, workedExample, workedExampleLoading],
  );

  const handleRetryAnalysis = useCallback(() => {
    if (!feedback) return;
    analyzeFiredFor.current = null;
    setAnalyzeError(null);
    const answeredId = answeredQuestionIdRef.current ?? question.id;
    // Re-fire by toggling the ref + setting a new key — re-running the
    // effect requires the dependency to change. Simpler: replicate the
    // fetch inline so retry doesn't depend on effect re-fire.
    (async () => {
      setAnalyzeLoading(true);
      try {
        const r = await fetch("/api/mastery-path/session/analyze", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sessionQuestionId: answeredId }),
        });
        if (!r.ok) {
          const text = await r.text();
          throw new Error(`status ${r.status}: ${text.slice(0, 160)}`);
        }
        const j = (await r.json()) as { card: AnalysisCardData };
        setAnalysisData(j.card);
        analyzeFiredFor.current = answeredId;
      } catch (err) {
        setAnalyzeError(err instanceof Error ? err.message : String(err));
      } finally {
        setAnalyzeLoading(false);
      }
    })();
  }, [feedback, question.id]);

  return (
    <motion.div
      key={question.id}
      {...transitions.pageBreathIn}
      className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6"
      data-testid="per-question-loop"
    >
      <LayoutGroup id={`question-${question.id}`}>
        {/* Header row: source-topic chip + on-a-roll indicator */}
        <div className="mb-4 flex items-center justify-center gap-2">
          {question.sourceTopicName && !looksLikeCuid(question.sourceTopicName) && (
            <span className="rounded-pill bg-muted px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
              {question.sourceTopicName}
            </span>
          )}
          {feedback?.progress?.currentStreak !== undefined && (
            <OnARollIndicator streak={feedback.progress.currentStreak} />
          )}
        </div>

        {/* Pedagogue ribbon — live strategy reasoningLine, only
            during the question (hidden once feedback arrives). */}
        {!feedback && (
          <div className="mb-3 flex justify-center">
            <PedagogueRibbon sessionId={sessionId} questionId={question.id} />
          </div>
        )}

        {/* Question prompt — calm card, body-lg type. The shared
            layoutId ties this card to the AnalysisCard's outer
            section so they morph as one motion when the answer is
            revealed (Framer Motion liquid transition). */}
        <motion.div
          layoutId={`question-frame-${question.id}`}
          className="rounded-card border border-border bg-card p-6 mb-5"
        >
          <p className="text-[var(--type-body-lg)] font-semibold leading-relaxed text-ink">
            {question.questionText}
          </p>
        </motion.div>

        {/* HintProgression replaces legacy single-hint button. The
            fallback path keeps `question.hint` working for question
            banks authored before the Pedagogue progressive-hint
            endpoint shipped. */}
        {!feedback && (
          <div className="mb-4">
            <HintProgression
              sessionId={sessionId}
              questionId={question.id}
              fallbackHint={question.hint ?? null}
            />
          </div>
        )}

        {/* Answer area — TF / options / text */}
        <div className="mb-5">
          <AnswerArea
            mode={renderMode}
            question={question}
            selectedIndex={selectedIndex}
            onSelectIndex={setSelectedIndex}
            textAnswer={textAnswer}
            onTextChange={setTextAnswer}
            feedback={feedback}
          />
        </div>

        {/* Confidence + submit (pre-feedback) */}
        {!feedback && (
          <div className="space-y-4">
            <ConfidenceSlider
              value={confidence}
              onChange={setConfidence}
              disabled={false}
            />
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!canSubmit || isSubmitting}
              className={cn(
                "inline-flex w-full items-center justify-center gap-2 rounded-pill",
                "bg-momentum px-5 py-3 text-sm font-bold text-white",
                "transition-all duration-150 ease-snap hover:bg-momentum-deep",
                "disabled:pointer-events-none disabled:opacity-50",
                "shadow-[var(--depth-1)]",
              )}
              data-testid="per-question-submit"
            >
              {isSubmitting ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                "Submit"
              )}
            </button>
          </div>
        )}

        {/* Analysis Card replaces the legacy FeedbackBanner */}
        <AnimatePresence mode="popLayout">
          {feedback && (
            <motion.div
              key="analysis-card-wrap"
              layoutId={`analysis-card-${question.id}`}
              {...transitions.cardLift}
              className="mt-1"
            >
              <AnalysisCard
                data={analysisData}
                loading={analyzeLoading}
                error={analyzeError}
                workedExample={workedExample}
                workedExampleLoading={workedExampleLoading}
                onContinue={onNext}
                onRetry={handleRetryAnalysis}
                onAttemptStrategy={handleAttemptStrategy}
                continueLabel={
                  feedback.nextPhase === "COMPLETE"
                    ? "See results"
                    : feedback.nextPhase === "REFLECTION"
                      ? "Reflect & finish"
                      : "Got it"
                }
              />
            </motion.div>
          )}
        </AnimatePresence>
      </LayoutGroup>
    </motion.div>
  );
}

// ─── Answer-area subview ─────────────────────────────────────────

function AnswerArea({
  mode,
  question,
  selectedIndex,
  onSelectIndex,
  textAnswer,
  onTextChange,
  feedback,
}: {
  mode: RenderMode;
  question: SessionQuestionPublic;
  selectedIndex: number | null;
  onSelectIndex: (i: number) => void;
  textAnswer: string;
  onTextChange: (s: string) => void;
  feedback: AnswerFeedback | null;
}) {
  if (mode === "tf") {
    return (
      <div className="grid grid-cols-2 gap-3">
        {["True", "False"].map((label, i) => (
          <OptionButton
            key={label}
            label={label}
            index={i}
            selectedIndex={selectedIndex}
            feedback={feedback}
            onSelect={onSelectIndex}
            mono
          />
        ))}
      </div>
    );
  }
  if (mode === "options") {
    return (
      <div className="space-y-2.5">
        {(question.options ?? []).map((option, i) => (
          <OptionButton
            key={i}
            label={option}
            index={i}
            selectedIndex={selectedIndex}
            feedback={feedback}
            onSelect={onSelectIndex}
            letter
          />
        ))}
      </div>
    );
  }
  return (
    <textarea
      value={textAnswer}
      onChange={(e) => onTextChange(e.target.value)}
      disabled={!!feedback}
      placeholder="Type your answer…"
      rows={3}
      className={cn(
        "w-full resize-none rounded-card border border-border bg-card",
        "px-4 py-3 text-sm text-ink",
        "focus:border-momentum focus:outline-none",
      )}
    />
  );
}

function OptionButton({
  label,
  index,
  selectedIndex,
  feedback,
  onSelect,
  letter,
  mono,
}: {
  label: string;
  index: number;
  selectedIndex: number | null;
  feedback: AnswerFeedback | null;
  onSelect: (i: number) => void;
  letter?: boolean;
  mono?: boolean;
}) {
  const isSelected = selectedIndex === index;
  const isCorrectOption = feedback && feedback.correctIndex === index;
  const isWrongSelected =
    feedback && isSelected && !feedback.isCorrect;

  return (
    <motion.button
      type="button"
      disabled={!!feedback}
      onClick={() => onSelect(index)}
      animate={isWrongSelected ? { x: [0, -6, 6, -3, 3, 0] } : {}}
      transition={{ duration: 0.35 }}
      className={cn(
        "flex w-full items-center gap-3 rounded-card border px-4 py-3 text-left transition-all",
        mono && "justify-center text-base font-bold",
        !feedback && isSelected && "border-momentum bg-momentum-soft",
        !feedback && !isSelected && "border-border hover:border-momentum/40",
        isCorrectOption && "border-progress bg-progress-soft text-progress-deep",
        isWrongSelected && "border-spark bg-momentum-soft text-momentum-deep",
        feedback && !isCorrectOption && !isWrongSelected && "opacity-40",
      )}
    >
      {letter && (
        <span
          className={cn(
            "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
            isCorrectOption
              ? "bg-progress text-white"
              : isWrongSelected
                ? "bg-spark text-white"
                : isSelected
                  ? "bg-momentum text-white"
                  : "bg-muted text-ink-muted",
          )}
        >
          {String.fromCharCode(65 + index)}
        </span>
      )}
      {!mono && <span className="flex-1 text-sm">{label}</span>}
      {mono && <span>{label}</span>}
      {isCorrectOption && (
        <CheckCircle2 className="h-5 w-5 shrink-0 text-progress" />
      )}
      {isWrongSelected && (
        <XCircle className="h-5 w-5 shrink-0 text-spark" />
      )}
    </motion.button>
  );
}

// ─── SSE event applier ───────────────────────────────────────────
// Phase 10e.3 — folds streamed `header`, `section`, `done`, `error`
// events into the partial AnalysisCardData held in component state.
// Each section arrives independently; the card renders whatever has
// landed so far. The `done` event seals the final shape (used to flip
// `loading` off downstream).

type AnalysisStreamEventLite =
  | { kind: "header"; text: string; isCorrect: boolean }
  | { kind: "section"; sectionKey: string; payload: unknown }
  | { kind: "done"; card: AnalysisCardData }
  | { kind: "error"; message: string };

function applyStreamEvent(
  event: string,
  parsed: unknown,
  setData: React.Dispatch<React.SetStateAction<AnalysisCardData | null>>,
  setError: React.Dispatch<React.SetStateAction<string | null>>,
) {
  if (typeof parsed !== "object" || parsed === null) return;
  const ev = parsed as AnalysisStreamEventLite;

  if (event === "error" || ev.kind === "error") {
    setError(("message" in ev && ev.message) || "stream error");
    return;
  }

  if (event === "done" || ev.kind === "done") {
    if ("card" in ev && ev.card) setData(ev.card);
    return;
  }

  if (event === "header" || ev.kind === "header") {
    setData((prev) => mergeHeader(prev, ev as { text: string; isCorrect: boolean }));
    return;
  }

  if (event === "section" || ev.kind === "section") {
    setData((prev) =>
      mergeSection(
        prev,
        (ev as { sectionKey: string; payload: unknown }).sectionKey,
        (ev as { sectionKey: string; payload: unknown }).payload,
      ),
    );
    return;
  }
}

function emptyPartialCard(
  questionId: string,
  isCorrect: boolean,
): AnalysisCardData {
  return {
    questionId,
    isCorrect,
    header: "",
    whyOrWhatHappened: { textMarkdown: "", generatedBy: "pending" },
    tip: null,
    trick: null,
    referBackTo: null,
    connectsTo: {
      prereqConcept: null,
      downstreamConcept: null,
      examConcept: null,
      generatedBy: "pending",
    },
    commonPitfall: null,
    peerVoice: null,
    verifierVerdict: null,
    cachedAt: new Date().toISOString(),
  };
}

function mergeHeader(
  prev: AnalysisCardData | null,
  ev: { text: string; isCorrect: boolean },
): AnalysisCardData {
  const base = prev ?? emptyPartialCard("", ev.isCorrect);
  return { ...base, isCorrect: ev.isCorrect, header: ev.text };
}

function mergeSection(
  prev: AnalysisCardData | null,
  sectionKey: string,
  payload: unknown,
): AnalysisCardData {
  const base = prev ?? emptyPartialCard("", false);
  switch (sectionKey) {
    case "whyOrWhatHappened":
      return {
        ...base,
        whyOrWhatHappened:
          (payload as AnalysisCardData["whyOrWhatHappened"]) ??
          base.whyOrWhatHappened,
      };
    case "tip":
      return { ...base, tip: payload as AnalysisCardData["tip"] };
    case "trick":
      return { ...base, trick: payload as AnalysisCardData["trick"] };
    case "referBackTo":
      return {
        ...base,
        referBackTo: payload as AnalysisCardData["referBackTo"],
      };
    case "connectsTo":
      return {
        ...base,
        connectsTo:
          (payload as AnalysisCardData["connectsTo"]) ?? base.connectsTo,
      };
    case "commonPitfall":
      return {
        ...base,
        commonPitfall: payload as AnalysisCardData["commonPitfall"],
      };
    default:
      return base;
  }
}

// ─── Helpers ─────────────────────────────────────────────────────

/**
 * Old SessionQuestion rows have `sourceTopicName` set to a raw concept
 * CUID (the engine used to forward StudySession.topicName as the
 * topic-name string for each question; for sessions where that field
 * was the conceptId, it propagated). We hide CUID-shaped values rather
 * than re-querying the DB on every render.
 */
function looksLikeCuid(value: string): boolean {
  // cuid2 format: starts with 'c', then 23+ lowercase alphanumeric.
  return /^c[a-z0-9]{20,}$/.test(value.trim());
}

function resolveRenderMode(q: SessionQuestionPublic): RenderMode {
  const t = q.questionType?.toUpperCase();
  if (t === "TRUE_FALSE") return "tf";
  if (t === "SHORT_ANSWER" || t === "LONG_ANSWER") return "text";
  if (t === "MULTIPLE_CHOICE" || t === "MULTIPLE_SELECT") {
    return q.options && q.options.length >= 2 ? "options" : "text";
  }
  if (q.options && q.options.length === 2) {
    const normalized = q.options.map((o) => o.trim().toLowerCase());
    if (normalized.includes("true") && normalized.includes("false"))
      return "tf";
  }
  if (q.options && q.options.length >= 2) return "options";
  return "text";
}
