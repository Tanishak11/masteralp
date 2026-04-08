"use client";

import { useState, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Shield,
  Loader2,
  CheckCircle2,
  XCircle,
  ChevronRight,
  Trophy,
  Target,
  Brain,
  Sparkles,
  ArrowRight,
} from "lucide-react";
import { ConfidenceInput } from "@/components/features/confidence/confidence-input";
import { PointFeedback, PointsSummary } from "@/components/features/gamification/point-feedback";
import { ReadinessMeter } from "@/components/features/gamification/readiness-meter";

interface BossQuestion {
  id: number;
  prompt: string;
  type: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  topic: string;
  difficulty: string;
  sourceReference?: string;
}

interface BossRoundProps {
  courseId: string;
  courseName: string;
  assessmentId?: string;
}

type Phase = "intro" | "loading" | "active" | "results";

interface QuestionState {
  selectedIndex: number | null;
  confidence: number | null;
  submitted: boolean;
  isCorrect: boolean;
  points: number;
}

export function BossRound({ courseId, assessmentId }: BossRoundProps) {
  const [phase, setPhase] = useState<Phase>("intro");
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<BossQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [states, setStates] = useState<Map<number, QuestionState>>(new Map());
  const [results, setResults] = useState<{
    correctCount: number;
    totalQuestions: number;
    totalPoints: number;
    calibrationScore: number;
    passed: boolean;
    readinessBefore: number;
    readinessAfter: number;
    newBadges: string[];
  } | null>(null);

  const startBossRound = useCallback(async () => {
    setPhase("loading");
    try {
      const res = await fetch("/api/student/boss-round", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId, assessmentId }),
      });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setAttemptId(data.attemptId);
      setQuestions(data.questions);
      setCurrentIdx(0);
      setStates(new Map());
      setPhase("active");
    } catch {
      setPhase("intro");
    }
  }, [courseId, assessmentId]);

  function selectAnswer(index: number) {
    const q = questions[currentIdx];
    if (!q) return;
    const existing = states.get(q.id);
    if (existing?.submitted) return;
    setStates((prev) => {
      const next = new Map(prev);
      next.set(q.id, { ...(existing ?? { confidence: null, submitted: false, isCorrect: false, points: 0 }), selectedIndex: index });
      return next;
    });
  }

  function setConfidence(value: number) {
    const q = questions[currentIdx];
    if (!q) return;
    const existing = states.get(q.id);
    if (existing?.submitted) return;
    setStates((prev) => {
      const next = new Map(prev);
      next.set(q.id, { ...(existing ?? { selectedIndex: null, submitted: false, isCorrect: false, points: 0 }), confidence: value });
      return next;
    });
  }

  function submitAnswer() {
    const q = questions[currentIdx];
    if (!q) return;
    const state = states.get(q.id);
    if (!state || state.selectedIndex === null || state.confidence === null) return;

    const isCorrect = state.selectedIndex === q.correctIndex;
    const conf = state.confidence;
    const basePoints = isCorrect
      ? { 1: 12, 2: 14, 3: 16, 4: 18, 5: 20 }[conf] ?? 16
      : { 1: -3, 2: -5, 3: -7, 4: -10, 5: -14 }[conf] ?? -7;
    const multiplier = q.difficulty === "HARD" ? 1.5 : 1.2;
    const points = Math.round(basePoints * multiplier);

    setStates((prev) => {
      const next = new Map(prev);
      next.set(q.id, { ...state, submitted: true, isCorrect, points });
      return next;
    });
  }

  async function finishRound() {
    if (!attemptId) return;
    setPhase("loading");

    const submissions = questions.map((q) => {
      const state = states.get(q.id);
      return {
        questionId: q.id,
        selectedIndex: state?.selectedIndex ?? 0,
        confidence: state?.confidence ?? 3,
      };
    });

    try {
      const res = await fetch("/api/student/boss-round", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId, action: "submit", attemptId, submissions }),
      });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setResults(data);
      setPhase("results");
    } catch {
      setPhase("active");
    }
  }

  function goNext() {
    if (currentIdx < questions.length - 1) {
      setCurrentIdx((i) => i + 1);
    } else {
      finishRound();
    }
  }

  if (phase === "intro") {
    return (
      <Card className="border-2 border-violet-200 dark:border-violet-800 bg-gradient-to-br from-violet-50/50 to-purple-50/30 dark:from-violet-950/50 dark:to-purple-950/30">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Shield className="h-5 w-5 text-violet-500" />
            Boss Round
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            The final challenge before your retake. Targets your weakest concepts with medium/hard questions and confidence scoring.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-3 gap-3 text-center text-xs">
            <div className="rounded-lg bg-background/80 p-2.5 border">
              <Target className="h-4 w-4 mx-auto mb-1 text-violet-500" />
              <p className="font-medium">Weak Topics</p>
              <p className="text-muted-foreground">Targeted questions</p>
            </div>
            <div className="rounded-lg bg-background/80 p-2.5 border">
              <Brain className="h-4 w-4 mx-auto mb-1 text-blue-500" />
              <p className="font-medium">Calibration</p>
              <p className="text-muted-foreground">Confidence tracked</p>
            </div>
            <div className="rounded-lg bg-background/80 p-2.5 border">
              <Trophy className="h-4 w-4 mx-auto mb-1 text-amber-500" />
              <p className="font-medium">Rewards</p>
              <p className="text-muted-foreground">XP + badge unlock</p>
            </div>
          </div>
          <Button onClick={startBossRound} className="w-full gap-2" size="lg">
            <Shield className="h-4 w-4" />
            Start Boss Round
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (phase === "loading") {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-violet-500 mb-4" />
          <p className="text-sm font-medium">Preparing your Boss Round...</p>
          <p className="text-xs text-muted-foreground mt-1">
            Building targeted challenges from your weak areas
          </p>
        </CardContent>
      </Card>
    );
  }

  if (phase === "results" && results) {
    const pct = Math.round((results.correctCount / results.totalQuestions) * 100);
    return (
      <Card className={cn(
        "border-2",
        results.passed
          ? "border-emerald-200 dark:border-emerald-800"
          : "border-amber-200 dark:border-amber-800"
      )}>
        <CardContent className="py-8 space-y-6">
          <div className="text-center space-y-2">
            {results.passed ? (
              <Trophy className="h-12 w-12 text-amber-500 mx-auto" />
            ) : (
              <Shield className="h-12 w-12 text-violet-400 mx-auto" />
            )}
            <h2 className="text-xl font-bold">
              {results.passed ? "Boss Round Cleared!" : "Keep Pushing"}
            </h2>
            <p className="text-4xl font-bold tabular-nums">{pct}%</p>
            <p className="text-muted-foreground">
              {results.correctCount}/{results.totalQuestions} correct
            </p>
          </div>

          <PointsSummary
            totalPoints={results.totalPoints}
            questionsAnswered={results.totalQuestions}
            correctCount={results.correctCount}
          />

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border p-3 text-center">
              <Brain className="h-4 w-4 mx-auto mb-1 text-blue-500" />
              <p className="text-lg font-bold tabular-nums">
                {Math.round(results.calibrationScore * 100)}%
              </p>
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider">
                Calibration
              </p>
            </div>
            <div className="rounded-xl border p-3 text-center">
              <Sparkles className="h-4 w-4 mx-auto mb-1 text-amber-500" />
              <p className="text-lg font-bold tabular-nums">
                +{Math.max(0, results.totalPoints)}
              </p>
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider">
                Points earned
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Readiness change</p>
            <div className="flex items-center gap-2">
              <ReadinessMeter
                score={results.readinessBefore}
                label="before"
                showScore={false}
                size="sm"
                className="flex-1"
              />
              <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
              <ReadinessMeter
                score={results.readinessAfter}
                label={results.readinessAfter >= 85 ? "RETAKE_READY" : results.readinessAfter >= 70 ? "NEARLY_READY" : "IMPROVING"}
                size="sm"
                className="flex-1"
              />
            </div>
          </div>

          {results.newBadges.length > 0 && (
            <div className="text-center space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-600">
                Badge Unlocked!
              </p>
              {results.newBadges.map((slug) => (
                <Badge key={slug} variant="secondary" className="text-xs">
                  {slug.replace(/-/g, " ")}
                </Badge>
              ))}
            </div>
          )}

          <Button onClick={() => { setPhase("intro"); setResults(null); }} className="w-full gap-2">
            {results.passed ? "Play Again" : "Try Again"}
          </Button>
        </CardContent>
      </Card>
    );
  }

  // Active phase
  const question = questions[currentIdx];
  const state = states.get(question?.id ?? -1);
  const canSubmit = state?.selectedIndex !== null && state?.confidence !== null && !state?.submitted;

  return (
    <Card className="border-2 border-violet-200 dark:border-violet-800">
      <CardContent className="py-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-violet-500" />
            <Badge variant="outline" className="text-xs">
              {currentIdx + 1}/{questions.length}
            </Badge>
            <Badge variant="secondary" className="text-xs">
              {question.topic}
            </Badge>
            <Badge className={cn(
              "text-[10px]",
              question.difficulty === "HARD"
                ? "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300"
                : "bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300"
            )}>
              {question.difficulty}
            </Badge>
          </div>
        </div>

        {/* Question dots */}
        <div className="flex gap-1">
          {questions.map((q, i) => {
            const s = states.get(q.id);
            return (
              <div
                key={q.id}
                className={cn(
                  "h-2 flex-1 rounded-full transition-all",
                  i === currentIdx && "ring-2 ring-violet-400 ring-offset-1",
                  !s?.submitted
                    ? "bg-zinc-200 dark:bg-zinc-700"
                    : s.isCorrect
                      ? "bg-emerald-500"
                      : "bg-red-500"
                )}
              />
            );
          })}
        </div>

        <p className="text-sm font-medium leading-relaxed">{question.prompt}</p>

        <div className="space-y-1.5">
          {question.options.map((option, i) => {
            const isSelected = state?.selectedIndex === i;
            const isCorrect = question.correctIndex === i;
            const revealed = state?.submitted;
            return (
              <button
                key={i}
                onClick={() => selectAnswer(i)}
                disabled={state?.submitted}
                className={cn(
                  "w-full text-left rounded-lg border p-2.5 text-sm transition-all",
                  revealed && isCorrect && "border-emerald-300 bg-emerald-50 dark:bg-emerald-950",
                  revealed && isSelected && !isCorrect && "border-red-300 bg-red-50 dark:bg-red-950",
                  !revealed && "hover:bg-muted/30 cursor-pointer",
                  !revealed && isSelected && "border-violet-400 bg-violet-50 dark:bg-violet-950"
                )}
              >
                <div className="flex items-center gap-2">
                  {revealed && isCorrect && <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />}
                  {revealed && isSelected && !isCorrect && <XCircle className="h-4 w-4 text-red-600 shrink-0" />}
                  <span>{option}</span>
                </div>
              </button>
            );
          })}
        </div>

        {!state?.submitted && (
          <ConfidenceInput
            value={state?.confidence ?? null}
            onChange={setConfidence}
          />
        )}

        {state?.submitted && (
          <PointFeedback
            points={state.points}
            isCorrect={state.isCorrect}
            confidence={state.confidence ?? 3}
          />
        )}

        {state?.submitted && question.explanation && (
          <div className="rounded-lg bg-blue-50/50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900 p-3 text-sm text-muted-foreground">
            <p className="font-medium text-foreground mb-1">Explanation</p>
            {question.explanation}
          </div>
        )}

        <div className="flex justify-between pt-1">
          {!state?.submitted ? (
            <Button
              onClick={submitAnswer}
              disabled={!canSubmit}
              className="gap-1.5"
            >
              Submit
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <Button onClick={goNext} className="gap-1.5">
              {currentIdx < questions.length - 1 ? "Next" : "See Results"}
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
