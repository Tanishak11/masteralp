"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { ConfidenceInput } from "@/components/features/confidence/confidence-input";
import { HandwrittenUpload } from "@/components/features/attempts/handwritten-upload";
import { BulkUpload } from "@/components/features/attempts/bulk-upload";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Loader2, ChevronLeft, ChevronRight, Send, Clock } from "lucide-react";
import { toast } from "sonner";

interface Question {
  id: string;
  type: string;
  prompt: string;
  points: number;
  options?: string[];
  sortOrder: number;
}

interface ResponseData {
  answer: unknown;
  confidence: string | number | null;
  timeSpent: number;
  startTime: number;
}

const CONFIDENCE_NUM_TO_ENUM: Record<number, string> = {
  1: "VERY_LOW",
  2: "LOW",
  3: "MEDIUM",
  4: "HIGH",
  5: "VERY_HIGH",
};

// Reverse map so we can restore the 1..5 button-highlight state after
// an answer has been serialized as the enum string in `response.confidence`.
const CONFIDENCE_ENUM_TO_NUM: Record<string, number> = {
  VERY_LOW: 1,
  LOW: 2,
  MEDIUM: 3,
  HIGH: 4,
  VERY_HIGH: 5,
};

export default function TakeAssessmentPage() {
  const { assessmentId, attemptId } = useParams<{
    assessmentId: string;
    attemptId: string;
  }>();
  const router = useRouter();

  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [responses, setResponses] = useState<Map<string, ResponseData>>(
    new Map()
  );
  const [submitting, setSubmitting] = useState(false);
  const [showSubmitDialog, setShowSubmitDialog] = useState(false);
  const [, setTimeLimit] = useState<number | null>(null);
  const [timeRemaining, setTimeRemaining] = useState<number | null>(null);
  const [, setAttemptStartTime] = useState<number | null>(null);

  const fetchQuestions = useCallback(async () => {
    const [qRes, aRes] = await Promise.all([
      fetch(`/api/student/assessments/${assessmentId}/questions`),
      fetch(`/api/student/assessments/${assessmentId}`),
    ]);

    if (qRes.ok) {
      const data = await qRes.json();
      setQuestions(data.questions);
      const initial = new Map<string, ResponseData>();
      for (const q of data.questions) {
        initial.set(q.id, {
          answer: null,
          confidence: null,
          timeSpent: 0,
          startTime: Date.now(),
        });
      }
      setResponses(initial);
    }

    if (aRes.ok) {
      const aData = await aRes.json();
      const assessment = aData.assessment;
      if (assessment?.timeLimit && assessment.timeLimit > 0) {
        setTimeLimit(assessment.timeLimit);
        const startedAt = aData.attempt?.createdAt
          ? new Date(aData.attempt.createdAt).getTime()
          : Date.now();
        setAttemptStartTime(startedAt);
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        const remaining = Math.max(0, assessment.timeLimit * 60 - elapsed);
        setTimeRemaining(remaining);
      }
    }

    setLoading(false);
  }, [assessmentId]);

  useEffect(() => {
    fetchQuestions();
  }, [fetchQuestions]);

  useEffect(() => {
    if (timeRemaining == null || timeRemaining <= 0) return;
    const interval = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev == null) return null;
        const next = prev - 1;
        if (next <= 0) {
          clearInterval(interval);
          handleSubmit();
          return 0;
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(interval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeRemaining != null && timeRemaining > 0]);

  function getResponse(questionId: string): ResponseData {
    return responses.get(questionId) || {
      answer: null,
      confidence: null,
      timeSpent: 0,
      startTime: Date.now(),
    };
  }

  function updateResponse(questionId: string, update: Partial<ResponseData>) {
    setResponses((prev) => {
      const next = new Map(prev);
      const existing = getResponse(questionId);
      next.set(questionId, { ...existing, ...update });
      return next;
    });
  }

  function handleNavigate(dir: number) {
    const current = questions[currentIndex];
    if (current) {
      const r = getResponse(current.id);
      updateResponse(current.id, {
        timeSpent: r.timeSpent + Math.floor((Date.now() - r.startTime) / 1000),
        startTime: Date.now(),
      });
    }
    setCurrentIndex((prev) => Math.max(0, Math.min(questions.length - 1, prev + dir)));
  }

  async function handleSubmit() {
    setSubmitting(true);

    const responseList = questions.map((q) => {
      const r = getResponse(q.id);
      return {
        questionId: q.id,
        answer: r.answer,
        confidence: r.confidence,
        timeSpent:
          r.timeSpent + Math.floor((Date.now() - r.startTime) / 1000),
      };
    });

    const res = await fetch(`/api/attempts/${attemptId}/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ responses: responseList }),
    });

    if (res.ok) {
      toast.success("Assessment submitted!");
      router.push(
        `/student/assessments/${assessmentId}/results/${attemptId}`
      );
    } else {
      toast.error("Submission failed");
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="text-center py-20">
        <p className="text-muted-foreground">
          No questions found for this assessment.
        </p>
      </div>
    );
  }

  const question = questions[currentIndex];
  const response = getResponse(question.id);
  const answeredCount = Array.from(responses.values()).filter(
    (r) => r.answer !== null
  ).length;
  const progress = (answeredCount / questions.length) * 100;

  return (
    <div className="max-w-3xl mx-auto">
      {/* Optional whole-attempt upload — for students who wrote everything
          on paper and want to attach one scan instead of typing. */}
      <BulkUpload attemptId={attemptId} />

      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">
            Question {currentIndex + 1}
          </span>
          <span className="text-sm text-muted-foreground">
            of {questions.length}
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          {timeRemaining != null && (
            <Badge
              variant={timeRemaining < 300 ? "destructive" : "outline"}
              className="gap-1 tabular-nums font-mono"
              role="timer"
              aria-live={timeRemaining < 300 ? "assertive" : "off"}
              aria-label={`${Math.floor(timeRemaining / 60)} minutes ${timeRemaining % 60} seconds remaining`}
            >
              <Clock className="h-3 w-3" />
              {Math.floor(timeRemaining / 60)}:{String(timeRemaining % 60).padStart(2, "0")}
            </Badge>
          )}
          <span className="text-xs text-muted-foreground tabular-nums">
            {answeredCount}/{questions.length} answered
          </span>
          <Badge variant="secondary" className="text-xs">{question.points} pts</Badge>
        </div>
      </div>

      <Progress value={progress} className="mb-6 h-1.5" />

      <Card className="mb-6">
        <CardContent className="py-8">
          <p className="text-lg mb-8 leading-relaxed">{question.prompt}</p>

          {question.type === "MULTIPLE_CHOICE" && question.options && (
            <RadioGroup
              value={
                response.answer != null
                  ? String(
                      (response.answer as { selectedIndex: number })
                        .selectedIndex
                    )
                  : ""
              }
              onValueChange={(val) =>
                updateResponse(question.id, {
                  answer: { selectedIndex: parseInt(val) },
                })
              }
              className="space-y-3"
            >
              {question.options.map((opt, i) => (
                <Label
                  key={i}
                  htmlFor={`opt-${i}`}
                  className={`flex items-center gap-3 p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                    response.answer != null &&
                    (response.answer as { selectedIndex: number })
                      .selectedIndex === i
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-zinc-300"
                  }`}
                >
                  <RadioGroupItem value={String(i)} id={`opt-${i}`} />
                  <span>{opt}</span>
                </Label>
              ))}
            </RadioGroup>
          )}

          {question.type === "MULTIPLE_SELECT" && question.options && (
            <div className="space-y-3">
              {question.options.map((opt, i) => {
                const selected =
                  ((response.answer as { selectedIndices?: number[] })
                    ?.selectedIndices || []) as number[];
                return (
                  <Label
                    key={i}
                    className={`flex items-center gap-3 p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                      selected.includes(i)
                        ? "border-primary bg-primary/5"
                        : "border-border hover:border-zinc-300"
                    }`}
                  >
                    <Checkbox
                      checked={selected.includes(i)}
                      onCheckedChange={(checked) => {
                        const newSelected = checked
                          ? [...selected, i]
                          : selected.filter((s) => s !== i);
                        updateResponse(question.id, {
                          answer: { selectedIndices: newSelected },
                        });
                      }}
                    />
                    <span>{opt}</span>
                  </Label>
                );
              })}
            </div>
          )}

          {question.type === "TRUE_FALSE" && (
            <RadioGroup
              value={
                response.answer != null
                  ? String((response.answer as { value: boolean }).value)
                  : ""
              }
              onValueChange={(val) =>
                updateResponse(question.id, {
                  answer: { value: val === "true" },
                })
              }
              className="space-y-3"
            >
              {["True", "False"].map((label) => (
                <Label
                  key={label}
                  htmlFor={`tf-${label}`}
                  className={`flex items-center gap-3 p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                    response.answer != null &&
                    String(
                      (response.answer as { value: boolean }).value
                    ) === label.toLowerCase()
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-zinc-300"
                  }`}
                >
                  <RadioGroupItem
                    value={label.toLowerCase()}
                    id={`tf-${label}`}
                  />
                  <span>{label}</span>
                </Label>
              ))}
            </RadioGroup>
          )}

          {question.type === "SHORT_ANSWER" && (
            <Input
              value={
                (response.answer as { text?: string })?.text || ""
              }
              onChange={(e) =>
                updateResponse(question.id, {
                  answer: { text: e.target.value },
                })
              }
              placeholder="Type your answer..."
              className="h-12 text-base"
            />
          )}

          {question.type === "LONG_ANSWER" && (
            <>
              <Textarea
                value={
                  (response.answer as { text?: string })?.text || ""
                }
                onChange={(e) =>
                  updateResponse(question.id, {
                    answer: {
                      // Preserve any photo flag already on the payload so
                      // typing doesn't wipe an attached photo.
                      ...(response.answer as Record<string, unknown> | null),
                      text: e.target.value,
                    },
                  })
                }
                placeholder="Write your response — or attach a photo below."
                rows={6}
                className="text-base"
              />
              <HandwrittenUpload
                attemptId={attemptId}
                questionId={question.id}
                onChange={(attached) => {
                  // Mark this question as answered in the progress bar even
                  // when the student only attached a photo (no text). The
                  // real photo path is stored server-side by the finalize
                  // route; `__hasPhoto` is just a client-side sentinel.
                  updateResponse(question.id, {
                    answer: {
                      ...(response.answer as Record<string, unknown> | null),
                      __hasPhoto: attached || undefined,
                    },
                  });
                }}
              />
            </>
          )}

          <div className="mt-6 pt-4 border-t">
            <ConfidenceInput
              value={
                // Accept either a raw number (legacy) or the enum string the
                // update writes back — both need to drive the active-button
                // highlight after click.
                typeof response.confidence === "number"
                  ? response.confidence
                  : typeof response.confidence === "string"
                    ? CONFIDENCE_ENUM_TO_NUM[response.confidence] ?? null
                    : null
              }
              onChange={(val: number) =>
                updateResponse(question.id, { confidence: CONFIDENCE_NUM_TO_ENUM[val] ?? "MEDIUM" })
              }
            />
          </div>
        </CardContent>
      </Card>

      {/* Question navigator */}
      <nav aria-label="Question navigation" className="flex flex-wrap justify-center gap-1.5 mb-5" role="tablist">
        {questions.map((_, i) => {
          const isAnswered = responses.get(questions[i].id)?.answer != null;
          const isCurrent = i === currentIndex;
          return (
            <button
              key={i}
              role="tab"
              aria-selected={isCurrent}
              aria-label={`Question ${i + 1}${isAnswered ? ", answered" : ", unanswered"}${isCurrent ? ", current" : ""}`}
              tabIndex={isCurrent ? 0 : -1}
              onClick={() => {
                const current = questions[currentIndex];
                if (current) {
                  const r = getResponse(current.id);
                  updateResponse(current.id, {
                    timeSpent: r.timeSpent + Math.floor((Date.now() - r.startTime) / 1000),
                    startTime: Date.now(),
                  });
                }
                setCurrentIndex(i);
              }}
              onKeyDown={(e) => {
                let next = i;
                if (e.key === "ArrowRight" || e.key === "ArrowDown") next = Math.min(questions.length - 1, i + 1);
                else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = Math.max(0, i - 1);
                else if (e.key === "Home") next = 0;
                else if (e.key === "End") next = questions.length - 1;
                else return;
                e.preventDefault();
                const target = e.currentTarget.parentElement?.children[next] as HTMLElement | undefined;
                target?.focus();
                target?.click();
              }}
              className={`h-8 w-8 rounded-lg text-xs font-medium transition-all duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none ${
                isCurrent
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : isAnswered
                  ? "bg-primary/15 text-primary"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              {i + 1}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          size="sm"
          onClick={() => handleNavigate(-1)}
          disabled={currentIndex === 0}
        >
          <ChevronLeft className="mr-1 h-4 w-4" />
          Previous
        </Button>

        {currentIndex < questions.length - 1 ? (
          <Button size="sm" onClick={() => handleNavigate(1)}>
            Next
            <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        ) : (
          <Button
            size="sm"
            onClick={() => setShowSubmitDialog(true)}
          >
            <Send className="mr-2 h-4 w-4" />
            Submit assessment
          </Button>
        )}
      </div>

      <AlertDialog open={showSubmitDialog} onOpenChange={setShowSubmitDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Submit assessment?</AlertDialogTitle>
            <AlertDialogDescription>
              You&apos;ve answered {answeredCount} of {questions.length} questions.
              {answeredCount < questions.length && (
                <span className="block mt-1 text-warning">
                  You have {questions.length - answeredCount} unanswered
                  questions.
                </span>
              )}
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <AlertDialogAction onClick={handleSubmit} disabled={submitting}>
              {submitting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Submit
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
