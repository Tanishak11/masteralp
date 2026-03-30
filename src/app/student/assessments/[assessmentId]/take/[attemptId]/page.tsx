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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { Loader2, ChevronLeft, ChevronRight, Send } from "lucide-react";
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
  confidence: string | null;
  timeSpent: number;
  startTime: number;
}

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

  const fetchQuestions = useCallback(async () => {
    const res = await fetch(
      `/api/student/assessments/${assessmentId}/questions`
    );
    if (res.ok) {
      const data = await res.json();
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
    setLoading(false);
  }, [assessmentId]);

  useEffect(() => {
    fetchQuestions();
  }, [fetchQuestions]);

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
      <div className="flex items-center justify-between mb-4">
        <div className="text-sm text-muted-foreground">
          Question {currentIndex + 1} of {questions.length}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground">
            {answeredCount}/{questions.length} answered
          </span>
          <Badge variant="outline">{question.points} pts</Badge>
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
            <Textarea
              value={
                (response.answer as { text?: string })?.text || ""
              }
              onChange={(e) =>
                updateResponse(question.id, {
                  answer: { text: e.target.value },
                })
              }
              placeholder="Write your response..."
              rows={6}
              className="text-base"
            />
          )}

          <div className="mt-6 pt-4 border-t">
            <Label className="text-sm text-muted-foreground mb-2 block">
              How confident are you?
            </Label>
            <Select
              value={response.confidence || ""}
              onValueChange={(val) =>
                updateResponse(question.id, { confidence: val })
              }
            >
              <SelectTrigger className="w-48">
                <SelectValue placeholder="Select confidence" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="LOW">Low</SelectItem>
                <SelectItem value="MEDIUM">Medium</SelectItem>
                <SelectItem value="HIGH">High</SelectItem>
                <SelectItem value="VERY_HIGH">Very High</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          onClick={() => handleNavigate(-1)}
          disabled={currentIndex === 0}
        >
          <ChevronLeft className="mr-1 h-4 w-4" />
          Previous
        </Button>

        <div className="flex gap-1.5">
          {questions.map((_, i) => (
            <button
              key={i}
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
              className={`h-8 w-8 rounded-md text-xs font-medium transition-colors ${
                i === currentIndex
                  ? "bg-primary text-primary-foreground"
                  : responses.get(questions[i].id)?.answer != null
                  ? "bg-zinc-200 text-zinc-700"
                  : "bg-zinc-100 text-zinc-400"
              }`}
            >
              {i + 1}
            </button>
          ))}
        </div>

        {currentIndex < questions.length - 1 ? (
          <Button onClick={() => handleNavigate(1)}>
            Next
            <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        ) : (
          <Button
            onClick={() => setShowSubmitDialog(true)}
            variant="default"
          >
            <Send className="mr-2 h-4 w-4" />
            Submit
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
                <span className="block mt-1 text-amber-600">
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
