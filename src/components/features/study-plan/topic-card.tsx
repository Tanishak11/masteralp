"use client";

import { useState, useCallback } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import {
  Zap,
  BookOpen,
  Target,
  ChevronDown,
  ChevronUp,
  Play,
  Sparkles,
  Clock,
  Loader2,
  CheckCircle2,
  XCircle,
  RefreshCcw,
  HelpCircle,
  AlertTriangle,
} from "lucide-react";
import { ReadinessBadge } from "./readiness-indicator";
import { SourceBadge } from "./source-badge";

interface MissionItem {
  id: string;
  type: string;
  title: string;
  isCompleted: boolean;
}

interface SourceRef {
  materialId?: string;
  materialTitle: string;
  chunkId?: string;
  sectionTitle?: string;
  pageNumber?: number;
  role?: string;
  matchReason?: string;
  confidence?: number;
  snippet?: string;
}

interface PracticeQ {
  type: string;
  prompt: string;
  options?: string[];
  correctIndex?: number;
  correctAnswer?: string;
  explanation: string;
  topic: string;
  difficulty: string;
  rationale?: string;
  sourceReference?: string;
}

interface TopicCardProps {
  id: string;
  type: string;
  title: string;
  description?: string | null;
  explanation?: string | null;
  sourceAttribution?: SourceRef[] | null;
  difficulty?: string | null;
  estimatedMinutes?: number | null;
  priority: number;
  rationale?: string | null;
  practiceQuestions?: PracticeQ[] | null;
  readinessStatus?: string | null;
  masteryScore?: number | null;
  status: string;
  items: MissionItem[];
  courseId: string;
  conceptName?: string;
  urgency?: "critical" | "important" | "recommended";
  whyShown?: string;
  onItemComplete: (itemId: string) => Promise<void>;
  onGenerateExplanation?: () => void;
  onGeneratePractice?: () => void;
}

const TYPE_CONFIG: Record<
  string,
  { icon: typeof Zap; label: string; accent: string; border: string }
> = {
  MISCONCEPTION_CORRECTION: {
    icon: Zap,
    label: "Misconception",
    accent: "text-destructive bg-destructive/10 dark:bg-red-950",
    border: "border-destructive/30 dark:border-red-800",
  },
  PRACTICE_DRILL: {
    icon: BookOpen,
    label: "Practice",
    accent: "text-info bg-info/10 dark:bg-teal-950 dark:text-teal-300",
    border: "border-info/30 dark:border-teal-800",
  },
  GAP_FILL: {
    icon: Target,
    label: "Learn",
    accent: "text-warning bg-warning/10 dark:bg-amber-950",
    border: "border-warning/30 dark:border-amber-800",
  },
};

const PRIORITY_CONFIG: Record<string, { label: string; class: string }> = {
  HIGH: { label: "High Priority", class: "bg-destructive/10 text-destructive dark:bg-red-900 dark:text-red-300" },
  MEDIUM: { label: "Medium", class: "bg-warning/10 text-warning dark:bg-amber-900 dark:text-amber-300" },
  LOW: { label: "Low", class: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400" },
};

function getPriorityLabel(priority: number): string {
  if (priority >= 70) return "HIGH";
  if (priority >= 40) return "MEDIUM";
  return "LOW";
}

export function TopicCard({
  type,
  title,
  description,
  explanation,
  sourceAttribution,
  difficulty,
  estimatedMinutes,
  priority,
  rationale,
  practiceQuestions,
  readinessStatus,
  masteryScore,
  status,
  items,
  courseId,
  urgency,
  whyShown,
  onItemComplete,
}: TopicCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [showPractice, setShowPractice] = useState(false);
  const [practiceState, setPracticeState] = useState<{
    currentIdx: number;
    selectedAnswer: number | null;
    showResult: boolean;
    score: number;
    done: boolean;
  }>({ currentIdx: 0, selectedAnswer: null, showResult: false, score: 0, done: false });
  const [loadingItem, setLoadingItem] = useState<string | null>(null);
  const [generatedExplanation, setGeneratedExplanation] = useState<string | null>(null);
  const [loadingExplanation, setLoadingExplanation] = useState(false);
  const [generatedQuestions, setGeneratedQuestions] = useState<PracticeQ[] | null>(null);
  const [loadingPractice, setLoadingPractice] = useState(false);

  const config = TYPE_CONFIG[type] ?? TYPE_CONFIG.GAP_FILL;
  const Icon = config.icon;
  const isCompleted = status === "COMPLETED";
  const completedCount = items.filter((i) => i.isCompleted).length;
  const priorityLabel = getPriorityLabel(priority);
  const priorityConfig = PRIORITY_CONFIG[priorityLabel];
  const sources = (sourceAttribution ?? []) as SourceRef[];
  const questions = generatedQuestions ?? (practiceQuestions as PracticeQ[] | null) ?? [];

  async function handleCheck(itemId: string) {
    setLoadingItem(itemId);
    try {
      await onItemComplete(itemId);
    } finally {
      setLoadingItem(null);
    }
  }

  const topicNameClean = title.replace(/^(Fix|Practice|Learn|Retake Prep):\s*/i, "");

  const fetchExplanation = useCallback(async () => {
    setLoadingExplanation(true);
    try {
      const res = await fetch("/api/study-plans/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topicName: topicNameClean, courseId }),
      });
      if (res.ok) {
        const data = await res.json();
        setGeneratedExplanation(data.explanation);
      }
    } catch {
      // silent
    } finally {
      setLoadingExplanation(false);
    }
  }, [topicNameClean, courseId]);

  const fetchPractice = useCallback(async () => {
    setLoadingPractice(true);
    try {
      const res = await fetch("/api/study-plans/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topicName: topicNameClean, courseId, count: 3 }),
      });
      if (res.ok) {
        const data = await res.json();
        setGeneratedQuestions(data.questions);
        setPracticeState({ currentIdx: 0, selectedAnswer: null, showResult: false, score: 0, done: false });
      }
    } catch {
      // silent
    } finally {
      setLoadingPractice(false);
    }
  }, [topicNameClean, courseId]);

  function handlePracticeAnswer(index: number) {
    if (practiceState.showResult) return;
    const q = questions[practiceState.currentIdx];
    const correct = q?.correctIndex;
    const isCorrect = correct !== undefined && index === correct;
    setPracticeState((s) => ({
      ...s,
      selectedAnswer: index,
      showResult: true,
      score: isCorrect ? s.score + 1 : s.score,
    }));
  }

  function handlePracticeNext() {
    if (practiceState.currentIdx + 1 >= questions.length) {
      setPracticeState((s) => ({ ...s, done: true }));
      return;
    }
    setPracticeState((s) => ({
      ...s,
      currentIdx: s.currentIdx + 1,
      selectedAnswer: null,
      showResult: false,
    }));
  }

  const displayExplanation = generatedExplanation ?? explanation;

  return (
    <Card className={cn(
      "transition-all",
      isCompleted && "opacity-60",
      !isCompleted && urgency === "critical" && "border-l-4 border-l-red-400 dark:border-l-red-600",
      !isCompleted && urgency === "important" && "border-l-4 border-l-amber-400 dark:border-l-amber-600",
      !isCompleted && !urgency && priorityLabel === "HIGH" && "border-l-4 border-l-red-400 dark:border-l-red-600"
    )}>
      <CardContent>
        <div className="flex items-start gap-3">
          <div className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border",
            config.accent,
            config.border
          )}>
            <Icon className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0 flex-1">
            {/* Header */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-semibold leading-snug">{title}</h3>
                  <Badge variant="outline" className="text-xs font-normal">
                    {config.label}
                  </Badge>
                  {priorityConfig && (
                    <span className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                      priorityConfig.class
                    )}>
                      {priorityConfig.label}
                    </span>
                  )}
                  {isCompleted && (
                    <Badge variant="secondary" className="text-xs">Done</Badge>
                  )}
                </div>
                {/* Meta row */}
                <div className="mt-1.5 flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                  {masteryScore != null && (
                    <span className="flex items-center gap-1">
                      <Target className="h-3 w-3" />
                      {Math.round(masteryScore)}% mastery
                    </span>
                  )}
                  {difficulty && (
                    <span className="flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3" />
                      {difficulty}
                    </span>
                  )}
                  {estimatedMinutes && (
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      ~{estimatedMinutes} min
                    </span>
                  )}
                  {readinessStatus && (
                    <ReadinessBadge level={readinessStatus} />
                  )}
                </div>
              </div>
            </div>

            {/* Why this is shown / Rationale */}
            {(whyShown || rationale) && (
              <div className={cn(
                "mt-2.5 flex items-start gap-2 rounded-lg p-2.5 text-sm",
                urgency === "critical" ? "bg-destructive/50 dark:bg-red-950/20" :
                urgency === "important" ? "bg-warning/50 dark:bg-amber-950/20" :
                "bg-muted/40"
              )}>
                <HelpCircle className={cn(
                  "mt-0.5 h-4 w-4 shrink-0",
                  urgency === "critical" ? "text-destructive" :
                  urgency === "important" ? "text-warning" :
                  "text-muted-foreground"
                )} />
                <p className="text-muted-foreground leading-relaxed">{whyShown || rationale}</p>
              </div>
            )}

            {/* Description (fallback when no rationale) */}
            {description && !rationale && !whyShown && (
              <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                {description}
              </p>
            )}

            {/* Source attribution — anchors are now clickable and deep-link
                to the exact chunk in the student's materials page. */}
            {sources.length > 0 && (
              <div className="mt-2.5 space-y-1.5">
                <div className="flex flex-wrap gap-1.5">
                  {sources.slice(0, 3).map((src, i) => (
                    <SourceBadge
                      key={i}
                      type={(src.role as "student" | "professor") ?? "student"}
                      title={src.materialTitle}
                      detail={
                        src.sectionTitle ??
                        (src.pageNumber ? `p.${src.pageNumber}` : undefined)
                      }
                      materialId={src.materialId}
                      chunkId={src.chunkId}
                      matchReason={src.matchReason}
                    />
                  ))}
                  {sources.length > 3 && (
                    <span className="text-xs text-muted-foreground self-center">
                      +{sources.length - 3} more
                    </span>
                  )}
                </div>
                {/* When the primary anchor has a "why this" reason, surface
                    it so the student knows why MasterAlp picked this section
                    specifically. This is the biggest trust lever on the
                    student side. */}
                {sources[0]?.matchReason && sources[0]?.materialId && (
                  <p className="text-[11px] text-muted-foreground italic leading-relaxed">
                    <span className="font-medium not-italic text-foreground/80">
                      Why this:
                    </span>{" "}
                    {sources[0].matchReason}
                    {sources[0].snippet && (
                      <span className="block mt-0.5 opacity-80 not-italic">
                        &ldquo;{sources[0].snippet}&rdquo;
                      </span>
                    )}
                  </p>
                )}
              </div>
            )}

            {/* Expand/Collapse */}
            <div className="mt-3 flex gap-2 flex-wrap">
              {displayExplanation && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setExpanded(!expanded)}
                  className="gap-1.5 text-xs"
                >
                  <Sparkles className="h-4 w-4 text-warning" />
                  {expanded ? "Hide explanation" : "Show explanation"}
                  {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </Button>
              )}
              {!displayExplanation && !loadingExplanation && (
                <Button variant="ghost" size="sm" onClick={fetchExplanation} className="gap-1.5 text-xs">
                  <Sparkles className="h-4 w-4 text-warning" />
                  Generate explanation
                </Button>
              )}
              {loadingExplanation && (
                <Button variant="ghost" size="sm" disabled className="gap-1.5 text-xs">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating...
                </Button>
              )}
              {questions.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShowPractice(!showPractice);
                    if (!showPractice) {
                      setPracticeState({ currentIdx: 0, selectedAnswer: null, showResult: false, score: 0, done: false });
                    }
                  }}
                  className="gap-1.5 text-xs"
                >
                  <Play className="h-4 w-4 text-info" />
                  {showPractice ? "Hide practice" : `Practice (${questions.length})`}
                </Button>
              )}
              {questions.length === 0 && !loadingPractice && (
                <Button variant="ghost" size="sm" onClick={fetchPractice} className="gap-1.5 text-xs">
                  <Play className="h-4 w-4 text-info" />
                  Generate practice
                </Button>
              )}
              {loadingPractice && (
                <Button variant="ghost" size="sm" disabled className="gap-1.5 text-xs">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating...
                </Button>
              )}
            </div>

            {/* Explanation panel */}
            {expanded && displayExplanation && (
              <div className="mt-3 rounded-lg border bg-muted/20 p-4 space-y-2">
                <div className="prose prose-sm dark:prose-invert max-w-none text-sm leading-relaxed whitespace-pre-wrap">
                  {displayExplanation}
                </div>
                <Button variant="outline" size="sm" onClick={fetchExplanation} className="gap-1.5 mt-2">
                  <RefreshCcw className="h-3 w-3" />
                  Regenerate
                </Button>
              </div>
            )}

            {/* Practice panel */}
            {showPractice && questions.length > 0 && (
              <div className="mt-3 rounded-lg border bg-muted/20 p-4 space-y-3">
                {!practiceState.done ? (
                  <PracticeInline
                    question={questions[practiceState.currentIdx]}
                    questionIndex={practiceState.currentIdx}
                    totalQuestions={questions.length}
                    selectedAnswer={practiceState.selectedAnswer}
                    showResult={practiceState.showResult}
                    score={practiceState.score}
                    onAnswer={handlePracticeAnswer}
                    onNext={handlePracticeNext}
                  />
                ) : (
                  <div className="text-center py-4 space-y-2">
                    <p className="text-2xl font-bold">
                      {practiceState.score}/{questions.length}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {practiceState.score === questions.length
                        ? "Excellent! You've mastered this topic."
                        : practiceState.score >= questions.length / 2
                          ? "Good progress! Keep reviewing."
                          : "More practice recommended. Review the explanation above."}
                    </p>
                    <div className="flex justify-center gap-2 pt-2">
                      <Button variant="outline" size="sm" onClick={() => setShowPractice(false)}>
                        Close
                      </Button>
                      <Button size="sm" onClick={() => {
                        setPracticeState({ currentIdx: 0, selectedAnswer: null, showResult: false, score: 0, done: false });
                      }}>
                        Try again
                      </Button>
                      <Button variant="outline" size="sm" onClick={fetchPractice} className="gap-1.5">
                        <RefreshCcw className="h-3 w-3" />
                        New questions
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Steps */}
            {!isCompleted && items.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {items.map((item) => (
                  <label
                    key={item.id}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors",
                      !item.isCompleted ? "cursor-pointer hover:bg-muted/40" : ""
                    )}
                  >
                    {loadingItem === item.id ? (
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                    ) : (
                      <Checkbox
                        checked={item.isCompleted}
                        disabled={item.isCompleted || isCompleted}
                        onCheckedChange={() => handleCheck(item.id)}
                      />
                    )}
                    <span className={cn(item.isCompleted && "text-muted-foreground line-through")}>
                      {item.title}
                    </span>
                  </label>
                ))}
                <p className="mt-1 text-xs text-muted-foreground">
                  {completedCount}/{items.length} steps complete
                </p>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function PracticeInline({
  question,
  questionIndex,
  totalQuestions,
  selectedAnswer,
  showResult,
  score,
  onAnswer,
  onNext,
}: {
  question: PracticeQ;
  questionIndex: number;
  totalQuestions: number;
  selectedAnswer: number | null;
  showResult: boolean;
  score: number;
  onAnswer: (i: number) => void;
  onNext: () => void;
}) {
  const [confidence, setConfidence] = useState<number | null>(null);
  const [pointsFeedback, setPointsFeedback] = useState<{ points: number; isCorrect: boolean } | null>(null);

  if (!question) return null;
  const correctIdx = question.correctIndex;

  function handleAnswer(index: number) {
    if (showResult || confidence === null) return;
    onAnswer(index);

    const isCorrect = correctIdx !== undefined && index === correctIdx;
    const basePoints = isCorrect
      ? { 1: 12, 2: 14, 3: 16, 4: 18, 5: 20 }[confidence] ?? 16
      : { 1: -3, 2: -5, 3: -7, 4: -10, 5: -14 }[confidence] ?? -7;
    const diff = question.difficulty?.toUpperCase() ?? "MEDIUM";
    const mult = diff === "HARD" ? 1.5 : diff === "EASY" ? 1.0 : 1.2;
    const points = Math.round(basePoints * mult);
    setPointsFeedback({ points, isCorrect });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Badge variant="outline" className="text-xs font-normal">
          Question {questionIndex + 1} of {totalQuestions}
        </Badge>
        <span className="text-xs text-muted-foreground">{score} correct</span>
      </div>
      <p className="text-sm font-medium leading-relaxed">{question.prompt}</p>

      {!showResult && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">How confident are you?</p>
          <div className="flex flex-wrap gap-1.5">
            {[
              { v: 1, l: "Guessing", c: "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700" },
              { v: 2, l: "Not sure", c: "bg-warning/10 dark:bg-amber-950 text-warning dark:text-amber-400 border-warning/30 dark:border-amber-800" },
              { v: 3, l: "Somewhat", c: "bg-info/10 dark:bg-teal-950 text-info dark:text-teal-300 border-info/30 dark:border-teal-800" },
              { v: 4, l: "Confident", c: "bg-success/10 dark:bg-emerald-950 text-success dark:text-emerald-400 border-success/30 dark:border-emerald-800" },
              { v: 5, l: "Very confident", c: "bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-400 border-violet-200 dark:border-violet-800" },
            ].map((lvl) => (
              <button
                key={lvl.v}
                onClick={() => setConfidence(lvl.v)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all",
                  confidence === lvl.v ? `${lvl.c} ring-1 ring-current` : lvl.c
                )}
              >
                {lvl.l}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* MC / TF options */}
      {question.options && question.options.length > 0 && (
        <div className="space-y-1.5">
          {question.options.map((option, i) => {
            const isSelected = selectedAnswer === i;
            const isCorrect = correctIdx === i;
            return (
              <button
                key={i}
                onClick={() => handleAnswer(i)}
                disabled={showResult || confidence === null}
                className={cn(
                  "w-full text-left rounded-lg border p-2.5 text-sm transition-colors",
                  showResult && isCorrect && "border-green-300 bg-success/10 dark:bg-green-950 dark:border-green-800",
                  showResult && isSelected && !isCorrect && "border-destructive/30 bg-destructive/10 dark:bg-red-950 dark:border-red-800",
                  !showResult && confidence !== null && "hover:bg-muted/30 cursor-pointer",
                  !showResult && confidence === null && "opacity-60 cursor-not-allowed",
                  !showResult && isSelected && "border-primary bg-primary/5"
                )}
              >
                <div className="flex items-center gap-2">
                  {showResult && isCorrect && <CheckCircle2 className="h-4 w-4 text-success shrink-0" />}
                  {showResult && isSelected && !isCorrect && <XCircle className="h-4 w-4 text-destructive shrink-0" />}
                  <span>{option}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Text answer (SHORT_ANSWER / CONCEPT_CHECK / TRUE_FALSE without
          options — the AI sometimes generates these types without an
          options array). We show a free-text input and reveal the model
          answer on submit. */}
      {(!question.options || question.options.length === 0) && (
        <TextAnswerInline
          answered={showResult}
          disabled={confidence === null}
          correctAnswer={showResult ? (question.correctAnswer ?? question.explanation) : undefined}
          onSubmit={(text) => {
            // We can't do client-side comparison for text answers.
            // Mark as "answered" (always index 0) and let the
            // confidence + reveal flow handle the feedback.
            if (text.trim().length > 0) handleAnswer(0);
          }}
        />
      )}

      {!showResult && confidence === null && (
        <p className="text-[11px] text-muted-foreground italic">Rate your confidence before answering</p>
      )}

      {showResult && pointsFeedback && (
        <div className={cn(
          "flex items-center gap-2 rounded-lg px-3 py-2 text-sm",
          pointsFeedback.points >= 0
            ? "bg-success/10 dark:bg-emerald-950 border border-success/30 dark:border-emerald-800"
            : "bg-destructive/10 dark:bg-red-950 border border-destructive/30 dark:border-red-800"
        )}>
          <span className={cn(
            "font-bold tabular-nums",
            pointsFeedback.points >= 0 ? "text-success dark:text-emerald-300" : "text-destructive dark:text-red-300"
          )}>
            {pointsFeedback.points >= 0 ? "+" : ""}{pointsFeedback.points} pts
          </span>
          <span className="text-xs text-muted-foreground">
            {pointsFeedback.isCorrect && confidence && confidence >= 4 ? "True mastery" :
             pointsFeedback.isCorrect && confidence && confidence <= 2 ? "Correct but unsure — review this" :
             !pointsFeedback.isCorrect && confidence && confidence >= 4 ? "Overconfident miss — needs attention" :
             !pointsFeedback.isCorrect && confidence && confidence <= 2 ? "Honest uncertainty — keep learning" :
             pointsFeedback.isCorrect ? "Correct" : "Incorrect"}
          </span>
        </div>
      )}

      {showResult && question.explanation && (
        <div className="rounded-lg bg-info/50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900 p-3 text-sm text-muted-foreground">
          <p className="font-medium text-foreground mb-1">Explanation</p>
          {question.explanation}
          {question.sourceReference && (
            <p className="mt-1 text-xs italic">Source: {question.sourceReference}</p>
          )}
        </div>
      )}
      {showResult && (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => { onNext(); setConfidence(null); setPointsFeedback(null); }}>
            {questionIndex + 1 >= totalQuestions ? "See results" : "Next question"}
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * Free-text answer input for SHORT_ANSWER / CONCEPT_CHECK / TRUE_FALSE
 * questions that don't have an options array. Shows a textarea, a submit
 * button, and — once answered — reveals the model answer.
 */
function TextAnswerInline({
  answered,
  disabled,
  correctAnswer,
  onSubmit,
}: {
  answered: boolean;
  disabled: boolean;
  correctAnswer?: string;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState("");
  return (
    <div className="space-y-2">
      {!answered ? (
        <>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={disabled}
            placeholder={disabled ? "Rate your confidence first" : "Type your answer..."}
            rows={2}
            className={cn(
              "w-full resize-none rounded-lg border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary",
              disabled && "opacity-60 cursor-not-allowed"
            )}
          />
          <Button
            size="sm"
            disabled={disabled || text.trim().length === 0}
            onClick={() => onSubmit(text)}
          >
            Submit answer
          </Button>
        </>
      ) : (
        <>
          {text && (
            <div className="rounded-lg border bg-muted/20 px-3 py-2 text-sm">
              <p className="text-xs font-medium text-muted-foreground mb-0.5">Your answer</p>
              {text}
            </div>
          )}
          {correctAnswer && (
            <div className="rounded-lg border border-success/30 bg-success/10 dark:bg-emerald-950 px-3 py-2 text-sm">
              <p className="text-xs font-medium text-success dark:text-emerald-300 mb-0.5">Model answer</p>
              {correctAnswer}
            </div>
          )}
        </>
      )}
    </div>
  );
}
