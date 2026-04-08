"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Loader2, BookOpen, CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface PracticeQuestion {
  prompt: string;
  options?: string[];
  answerKey?: { correctIndex: number };
}

interface Props {
  conceptName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCompleted?: () => void;
}

export function PracticeModal({ conceptName, open, onOpenChange, onCompleted }: Props) {
  const [loading, setLoading] = useState(false);
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);

  async function loadQuestions() {
    setLoading(true);
    setQuestions([]);
    setCurrentIdx(0);
    setSelectedAnswer(null);
    setShowResult(false);
    setScore(0);
    setDone(false);

    try {
      const res = await fetch("/api/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conceptName, count: 3, difficulty: "MEDIUM" }),
      });

      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setQuestions(data.questions ?? []);
    } catch {
      setQuestions([]);
    } finally {
      setLoading(false);
    }
  }

  function handleAnswer(index: number) {
    if (showResult) return;
    setSelectedAnswer(index);
    setShowResult(true);
    const correct = questions[currentIdx]?.answerKey?.correctIndex;
    if (correct !== undefined && index === correct) {
      setScore((s) => s + 1);
    }
  }

  function handleNext() {
    if (currentIdx + 1 >= questions.length) {
      setDone(true);
      onCompleted?.();
      return;
    }
    setCurrentIdx((i) => i + 1);
    setSelectedAnswer(null);
    setShowResult(false);
  }

  const currentQ = questions[currentIdx];
  const correctIdx = currentQ?.answerKey?.correctIndex;

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (v && questions.length === 0 && !loading) {
          loadQuestions();
        }
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookOpen className="h-4 w-4" />
            Practice: {conceptName}
          </DialogTitle>
        </DialogHeader>

        {loading && (
          <div className="flex flex-col items-center justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground mb-3" />
            <p className="text-sm text-muted-foreground">Generating practice questions...</p>
          </div>
        )}

        {!loading && questions.length === 0 && (
          <div className="py-10 text-center">
            <p className="text-sm text-muted-foreground mb-4">
              No practice questions available. Try again later.
            </p>
            <Button variant="outline" onClick={loadQuestions}>
              Retry
            </Button>
          </div>
        )}

        {!loading && questions.length > 0 && !done && currentQ && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <Badge variant="outline" className="text-xs font-normal">
                Question {currentIdx + 1} of {questions.length}
              </Badge>
              <span className="text-xs text-muted-foreground">{score} correct so far</span>
            </div>

            <p className="text-sm font-medium leading-relaxed">{currentQ.prompt}</p>

            {currentQ.options && currentQ.options.length > 0 && (
              <div className="space-y-2">
                {currentQ.options.map((option, i) => {
                  const isSelected = selectedAnswer === i;
                  const isCorrect = correctIdx === i;
                  return (
                    <button
                      key={i}
                      onClick={() => handleAnswer(i)}
                      disabled={showResult}
                      className={cn(
                        "w-full text-left rounded-lg border p-3 text-sm transition-colors",
                        showResult && isCorrect && "border-green-300 bg-success/10",
                        showResult && isSelected && !isCorrect && "border-destructive/30 bg-destructive/10",
                        !showResult && "hover:bg-muted/30 cursor-pointer",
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

            {showResult && (
              <div className="flex justify-end">
                <Button size="sm" onClick={handleNext}>
                  {currentIdx + 1 >= questions.length ? "See results" : "Next question"}
                </Button>
              </div>
            )}
          </div>
        )}

        {done && (
          <div className="py-8 text-center space-y-3">
            <p className="text-3xl font-bold">
              {score}/{questions.length}
            </p>
            <p className="text-sm text-muted-foreground">
              {score === questions.length
                ? "Perfect score! Great understanding."
                : score >= questions.length / 2
                ? "Good effort! Keep practicing."
                : "More practice needed. Review the concept and try again."}
            </p>
            <div className="flex justify-center gap-2 pt-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <Button onClick={loadQuestions}>
                Try again
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
