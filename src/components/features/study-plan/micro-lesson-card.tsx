"use client";

import { useState, useCallback } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Sparkles,
  Zap,
  BookOpen,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Loader2,
  RotateCcw,
  Play,
  ThumbsUp,
  HelpCircle,
  FileText,
} from "lucide-react";

export interface MicroLessonData {
  id: string;
  title: string;
  hook: string;
  whyItMatters: string;
  teachingBeats: string[];
  analogy: string | null;
  commonMistake: string | null;
  recap: string;
  conceptCheck: {
    prompt: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  } | null;
  /** Legacy rows persisted plain title strings; newer rows store
   *  { topic, snippet }. Accept both shapes so existing micro-lessons still
   *  render without a back-fill migration. */
  sourceReferences: Array<string | { topic: string; snippet: string }>;
  topicName: string;
  difficulty: string;
  lessonType: string;
}

interface MicroLessonCardProps {
  lesson: MicroLessonData;
  onReaction?: (lessonId: string, reaction: string) => void;
  onAction?: (lessonId: string, action: string) => void;
  onGenerateAnother?: (topicName: string) => void;
  className?: string;
}

type Phase = "hook" | "learn" | "check" | "done";

export function MicroLessonCard({
  lesson,
  onReaction,
  onAction,
  onGenerateAnother,
  className,
}: MicroLessonCardProps) {
  const [phase, setPhase] = useState<Phase>("hook");
  const [checkAnswer, setCheckAnswer] = useState<number | null>(null);
  const [showCheckResult, setShowCheckResult] = useState(false);

  const typeLabel =
    {
      CONCEPT_BREAKDOWN: "Quick Learn",
      MISTAKE_CORRECTION: "Why You Missed This",
      FORMULA_BOOST: "Memory Boost",
      ANALOGY_EXPLANATION: "Fast Fix",
      TEST_REVIEW: "Before You Retry",
      FAST_REVIEW: "60-sec Review",
      WRONG_ANSWER_FIX: "Answer Fix",
    }[lesson.lessonType] ?? "Quick Learn";

  function handleCheckAnswer(index: number) {
    setCheckAnswer(index);
    setShowCheckResult(true);
  }

  return (
    <Card
      className={cn(
        "overflow-hidden border-l-4 transition-all",
        lesson.lessonType === "MISTAKE_CORRECTION"
          ? "border-l-red-400 dark:border-l-red-600"
          : lesson.lessonType === "FAST_REVIEW"
            ? "border-l-violet-400 dark:border-l-violet-600"
            : "border-l-amber-400 dark:border-l-amber-600",
        className
      )}
    >
      <CardContent className="space-y-3">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Badge
                variant="secondary"
                className="text-[10px] font-semibold uppercase tracking-wider"
              >
                <Zap className="h-2.5 w-2.5 mr-1" />
                {typeLabel}
              </Badge>
              <Badge variant="outline" className="text-[10px]">
                {lesson.topicName}
              </Badge>
            </div>
            <h3 className="font-semibold text-sm leading-snug">
              {lesson.title}
            </h3>
          </div>
        </div>

        {/* Hook Phase */}
        {phase === "hook" && (
          <div className="space-y-3">
            <p className="text-sm font-medium text-primary leading-relaxed">
              {lesson.hook}
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {lesson.whyItMatters}
            </p>
            <Button
              size="sm"
              onClick={() => setPhase("learn")}
              className="gap-1.5"
            >
              <BookOpen className="h-4 w-4" />
              Learn this
              <ChevronRight className="h-3 w-3" />
            </Button>
          </div>
        )}

        {/* Learn Phase */}
        {phase === "learn" && (
          <div className="space-y-3">
            <div className="space-y-2">
              {lesson.teachingBeats.map((beat, i) => (
                <div key={i} className="flex gap-2.5 text-sm">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
                    {i + 1}
                  </span>
                  <p className="leading-relaxed text-muted-foreground">
                    {beat}
                  </p>
                </div>
              ))}
            </div>

            {lesson.analogy && (
              <div className="rounded-lg bg-warning/10 dark:bg-amber-950 border border-warning/30 dark:border-amber-800 p-3 text-sm">
                <p className="font-medium text-amber-800 dark:text-amber-200 mb-0.5 text-xs">
                  Think of it this way
                </p>
                <p className="text-warning dark:text-amber-300 leading-relaxed">
                  {lesson.analogy}
                </p>
              </div>
            )}

            {lesson.commonMistake && (
              <div className="rounded-lg bg-destructive/10 dark:bg-red-950 border border-destructive/30 dark:border-red-800 p-3 text-sm">
                <p className="font-medium text-red-800 dark:text-red-200 mb-0.5 text-xs">
                  Common mistake
                </p>
                <p className="text-destructive dark:text-red-300 leading-relaxed">
                  {lesson.commonMistake}
                </p>
              </div>
            )}

            <div className="rounded-lg bg-primary/5 border border-primary/10 p-3">
              <p className="text-sm font-medium">{lesson.recap}</p>
            </div>

            {lesson.sourceReferences.length > 0 && (
              <MicroLessonCitations refs={lesson.sourceReferences} />
            )}

            <div className="flex gap-2 flex-wrap">
              {lesson.conceptCheck ? (
                <Button
                  size="sm"
                  onClick={() => setPhase("check")}
                  className="gap-1.5"
                >
                  <Play className="h-4 w-4" />
                  Test me now
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() => setPhase("done")}
                  className="gap-1.5"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Got it
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Check Phase */}
        {phase === "check" && lesson.conceptCheck && (
          <div className="space-y-3">
            <p className="text-sm font-medium">
              {lesson.conceptCheck.prompt}
            </p>
            <div className="space-y-1.5">
              {lesson.conceptCheck.options.map((option, i) => {
                const isSelected = checkAnswer === i;
                const isCorrect = lesson.conceptCheck!.correctIndex === i;
                return (
                  <button
                    key={i}
                    onClick={() => handleCheckAnswer(i)}
                    disabled={showCheckResult}
                    className={cn(
                      "w-full text-left rounded-lg border p-2.5 text-sm transition-colors",
                      showCheckResult && isCorrect &&
                        "border-emerald-300 bg-success/10 dark:bg-emerald-950 dark:border-emerald-800",
                      showCheckResult && isSelected && !isCorrect &&
                        "border-destructive/30 bg-destructive/10 dark:bg-red-950 dark:border-red-800",
                      !showCheckResult && "hover:bg-muted/30 cursor-pointer"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      {showCheckResult && isCorrect && (
                        <CheckCircle2 className="h-4 w-4 text-success shrink-0" />
                      )}
                      {showCheckResult && isSelected && !isCorrect && (
                        <XCircle className="h-4 w-4 text-destructive shrink-0" />
                      )}
                      <span>{option}</span>
                    </div>
                  </button>
                );
              })}
            </div>
            {showCheckResult && (
              <>
                <div className="rounded-lg bg-info/50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900 p-3 text-sm text-muted-foreground">
                  {lesson.conceptCheck.explanation}
                </div>
                <Button
                  size="sm"
                  onClick={() => setPhase("done")}
                  className="gap-1.5"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Continue
                </Button>
              </>
            )}
          </div>
        )}

        {/* Done Phase */}
        {phase === "done" && (
          <div className="space-y-3">
            <div className="text-center py-2">
              <Sparkles className="h-6 w-6 text-warning mx-auto mb-1" />
              <p className="text-sm font-medium">Micro-lesson complete!</p>
              <p className="text-xs text-muted-foreground">+10 XP</p>
            </div>
            <div className="flex flex-wrap gap-2 justify-center">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onReaction?.(lesson.id, "clicked");
                  onAction?.(lesson.id, "clicked");
                }}
                className="gap-1.5 text-xs"
              >
                <ThumbsUp className="h-3 w-3" />
                This clicked
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onReaction?.(lesson.id, "confused");
                  onAction?.(lesson.id, "simplify");
                }}
                className="gap-1.5 text-xs"
              >
                <HelpCircle className="h-3 w-3" />
                Still confusing
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onGenerateAnother?.(lesson.topicName)}
                className="gap-1.5 text-xs"
              >
                <RotateCcw className="h-3 w-3" />
                Another example
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onAction?.(lesson.id, "test_me")}
                className="gap-1.5 text-xs"
              >
                <Play className="h-3 w-3" />
                Test me now
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// Renders citation chips labeled by topic. Clicking a chip reveals the
// grounding snippet. Legacy rows with plain title strings fall through to a
// title-only chip with no expandable body.
function MicroLessonCitations({
  refs,
}: {
  refs: Array<string | { topic: string; snippet: string }>;
}) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
        <FileText className="h-3 w-3" />
        <span>Based on:</span>
        {refs.slice(0, 4).map((ref, i) => {
          const topic = typeof ref === "string" ? ref : ref.topic;
          const hasSnippet = typeof ref !== "string" && !!ref.snippet;
          const isOpen = open === i;
          if (!hasSnippet) {
            return (
              <span
                key={i}
                className="inline-flex items-center rounded-md border bg-background px-1.5 py-0.5"
              >
                {topic}
              </span>
            );
          }
          return (
            <button
              key={i}
              type="button"
              onClick={() => setOpen(isOpen ? null : i)}
              aria-expanded={isOpen}
              className={cn(
                "inline-flex items-center rounded-md border bg-background px-1.5 py-0.5 transition-colors hover:bg-muted",
                isOpen && "bg-muted"
              )}
            >
              {topic}
            </button>
          );
        })}
      </div>
      {open !== null && typeof refs[open] === "object" && (
        <div className="rounded-md border bg-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground whitespace-pre-wrap">
          {(refs[open] as { topic: string; snippet: string }).snippet}
        </div>
      )}
    </div>
  );
}

export function MicroLessonGenerateButton({
  topicName,
  courseId,
  onGenerated,
  className,
}: {
  topicName: string;
  courseId: string;
  onGenerated?: (lesson: MicroLessonData) => void;
  className?: string;
}) {
  const [loading, setLoading] = useState(false);

  const generate = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/student/micro-lessons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId, topicName }),
      });
      if (res.ok) {
        const data = await res.json();
        onGenerated?.({
          id: data.lesson.id,
          ...data.content,
          topicName,
        });
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [courseId, topicName, onGenerated]);

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={generate}
      disabled={loading}
      className={cn("gap-1.5 text-xs", className)}
    >
      {loading ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <Zap className="h-3 w-3 text-warning" />
      )}
      {loading ? "Generating..." : "Quick Learn"}
    </Button>
  );
}
