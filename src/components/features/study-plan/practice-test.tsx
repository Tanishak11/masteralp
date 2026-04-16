"use client";

import { useState, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Loader2,
  Play,
  CheckCircle2,
  XCircle,
  ChevronRight,
  ChevronLeft,
  RotateCcw,
  FileText,
  Target,
  Clock,
  ArrowRight,
  Sparkles,
  BarChart3,
} from "lucide-react";

// NOTE: the question shape here is PUBLIC-only. No correctIndex /
// correctAnswer / explanation. Those fields live server-side on the
// practice session and arrive lazily via /api/student/practice-grade
// AFTER the student submits each answer. This is what finally kills
// the "answers already in the network payload" leak — before, any
// student with DevTools could read the answer sheet before clicking.
interface PracticeQuestion {
  id: number;
  type: string;
  prompt: string;
  options?: string[];
  topic: string;
  difficulty: string;
  sourceReference?: string;
}

type RenderMode = "tf" | "options" | "text";

/**
 * Determine how to render a question. Uses explicit `type` when
 * available, otherwise applies heuristics based on the options array.
 * This prevents TRUE_FALSE questions from rendering as short-answer
 * textareas when the generator omits the options array.
 */
function resolveRenderMode(q: PracticeQuestion): RenderMode {
  const t = q.type?.toUpperCase();
  if (t === "TRUE_FALSE") return "tf";
  if (t === "SHORT_ANSWER" || t === "LONG_ANSWER" || t === "CONCEPT_CHECK") return "text";
  if (t === "MULTIPLE_CHOICE" || t === "MULTIPLE_SELECT") {
    return q.options && q.options.length >= 2 ? "options" : "text";
  }
  // No explicit type — heuristic fallback for legacy data.
  if (q.options && q.options.length === 2) {
    const normalized = q.options.map((o) => o.trim().toLowerCase());
    if (normalized.includes("true") && normalized.includes("false")) {
      return "tf";
    }
  }
  if (q.options && q.options.length >= 2) return "options";
  return "text";
}

interface PracticeTestResult {
  sessionId: string;
  title: string;
  difficulty: string;
  questions: PracticeQuestion[];
  topicsCovered: string[];
  materialSourceCount: number;
  materialTitles: string[];
}

/** Per-question feedback populated after the student submits each answer. */
interface QuestionFeedback {
  isCorrect: boolean;
  correctIndex?: number;
  correctAnswer?: string;
  explanation?: string;
}

type Difficulty = "EASY" | "MEDIUM" | "HARD";

type TestPhase = "config" | "loading" | "active" | "review" | "results";

interface UserAnswer {
  questionId: number;
  selectedIndex?: number;
  textAnswer?: string;
  isCorrect?: boolean;
  confidence?: number;
  points?: number;
}

interface CalibrationVerdict {
  verdict: "well_calibrated" | "overconfident" | "underconfident";
  message: string;
  tip: string | null;
}

interface CalibrationTrend {
  recentScore: number;
  lifetimeScore: number;
  direction: "improving" | "declining" | "stable";
  message: string;
}

const DIFFICULTY_CONFIG: Record<Difficulty, { label: string; desc: string; color: string; bg: string; ring: string }> = {
  EASY: {
    label: "Easy",
    desc: "Recall & basic understanding",
    color: "text-success dark:text-emerald-300",
    bg: "bg-success/10 dark:bg-emerald-950 border-success/30 dark:border-emerald-800",
    ring: "ring-emerald-500",
  },
  MEDIUM: {
    label: "Medium",
    desc: "Application & connection",
    color: "text-warning dark:text-amber-300",
    bg: "bg-warning/10 dark:bg-amber-950 border-warning/30 dark:border-amber-800",
    ring: "ring-amber-500",
  },
  HARD: {
    label: "Hard",
    desc: "Analysis & synthesis",
    color: "text-destructive dark:text-red-300",
    bg: "bg-destructive/10 dark:bg-red-950 border-destructive/30 dark:border-red-800",
    ring: "ring-red-500",
  },
};

const QUESTION_COUNTS = [5, 10, 15, 20];

interface PracticeTestProps {
  courseId: string;
  courseName: string;
}

export function PracticeTest({ courseId }: PracticeTestProps) {
  const [phase, setPhase] = useState<TestPhase>("config");
  const [difficulty, setDifficulty] = useState<Difficulty>("MEDIUM");
  const [questionCount, setQuestionCount] = useState(10);
  const [test, setTest] = useState<PracticeTestResult | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Map<number, UserAnswer>>(new Map());
  const [showExplanation, setShowExplanation] = useState(false);
  const [startTime, setStartTime] = useState<number>(0);
  const [endTime, setEndTime] = useState<number>(0);
  // Per-question feedback (correct answer + explanation) returned from the
  // server AFTER the student submits. The map is only ever populated for
  // questions the student has already answered — so the full answer sheet
  // is never in browser state.
  const [feedbackByQuestion, setFeedbackByQuestion] = useState<
    Map<number, QuestionFeedback>
  >(new Map());
  // Per-question calibration feedback returned from /api/student/practice-score
  const [calibrationFeedback, setCalibrationFeedback] = useState<
    Map<number, CalibrationVerdict>
  >(new Map());
  const [calibrationTrend, setCalibrationTrend] = useState<CalibrationTrend | null>(null);

  /**
   * Persist a single response to the backend so it counts toward mastery,
   * calibration, gamification, AND triggers the new error classifier. The
   * response includes inline calibration feedback we surface immediately.
   */
  const recordAnswer = useCallback(
    async (q: PracticeQuestion, isCorrect: boolean, confidence: number, answer: unknown) => {
      try {
        const res = await fetch("/api/student/practice-score", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            courseId,
            questionPrompt: q.prompt,
            questionType: q.type,
            difficulty: q.difficulty?.toUpperCase() ?? "MEDIUM",
            answer,
            isCorrect,
            confidenceLevel: confidence,
            topicName: q.topic,
            sourceReference: q.sourceReference,
          }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.calibrationFeedback) {
          setCalibrationFeedback((prev) => {
            const next = new Map(prev);
            next.set(q.id, data.calibrationFeedback);
            return next;
          });
        }
        if (data.calibrationTrend) {
          setCalibrationTrend(data.calibrationTrend);
        }
      } catch {
        // Fire-and-forget — don't block the UI on a failed persist
      }
    },
    [courseId],
  );

  const generateTest = useCallback(async () => {
    setPhase("loading");
    try {
      const res = await fetch("/api/study-plans/practice-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId, difficulty, questionCount }),
      });
      if (!res.ok) throw new Error("Failed");
      const data: PracticeTestResult = await res.json();
      setTest(data);
      setCurrentIdx(0);
      setAnswers(new Map());
      setFeedbackByQuestion(new Map());
      setCalibrationFeedback(new Map());
      setShowExplanation(false);
      setStartTime(Date.now());
      setPhase("active");
    } catch {
      setPhase("config");
    }
  }, [courseId, difficulty, questionCount]);

  const [currentConfidence, setCurrentConfidence] = useState<number | null>(null);

  /**
   * Grade a single submission server-side. Answer keys never live in the
   * browser — this POST is what reveals {isCorrect, correctIndex,
   * correctAnswer, explanation} for one question at a time.
   */
  const gradeAnswer = useCallback(
    async (
      questionIndex: number,
      submission: { selectedIndex?: number; text?: string }
    ): Promise<QuestionFeedback> => {
      if (!test?.sessionId) return { isCorrect: false };
      try {
        const res = await fetch("/api/student/practice-grade", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: test.sessionId,
            questionIndex,
            ...submission,
          }),
        });
        if (!res.ok) return { isCorrect: false };
        return (await res.json()) as QuestionFeedback;
      } catch {
        return { isCorrect: false };
      }
    },
    [test?.sessionId]
  );

  async function selectAnswer(questionId: number, selectedIndex: number) {
    if (answers.has(questionId)) return;
    if (currentConfidence === null) return;
    const q = test?.questions.find((q) => q.id === questionId);
    if (!q) return;

    // Ask the server to grade. The browser still doesn't know the answer
    // until this resolves — and only for this one question.
    const feedback = await gradeAnswer(q.id, { selectedIndex });
    setFeedbackByQuestion((prev) => {
      const next = new Map(prev);
      next.set(q.id, feedback);
      return next;
    });

    const isCorrect = feedback.isCorrect;
    const basePoints = isCorrect
      ? { 1: 12, 2: 14, 3: 16, 4: 18, 5: 20 }[currentConfidence] ?? 16
      : { 1: -3, 2: -5, 3: -7, 4: -10, 5: -14 }[currentConfidence] ?? -7;
    const diff = q.difficulty?.toUpperCase() ?? "MEDIUM";
    const mult = diff === "HARD" ? 1.5 : diff === "EASY" ? 1.0 : 1.2;
    const points = Math.round(basePoints * mult);
    setAnswers((prev) => {
      const next = new Map(prev);
      next.set(questionId, { questionId, selectedIndex, isCorrect, confidence: currentConfidence, points });
      return next;
    });
    setShowExplanation(true);
    // Persist + fetch calibration feedback inline (fire-and-forget)
    void recordAnswer(q, isCorrect, currentConfidence, selectedIndex);
  }

  async function submitTextAnswer(questionId: number, text: string) {
    if (answers.has(questionId)) return;
    const q = test?.questions.find((q) => q.id === questionId);
    if (!q) return;

    const feedback = await gradeAnswer(q.id, { text });
    setFeedbackByQuestion((prev) => {
      const next = new Map(prev);
      next.set(q.id, feedback);
      return next;
    });

    setAnswers((prev) => {
      const next = new Map(prev);
      next.set(questionId, {
        questionId,
        textAnswer: text,
        isCorrect: feedback.isCorrect,
      });
      return next;
    });
    setShowExplanation(true);
  }

  function goNext() {
    if (!test) return;
    setShowExplanation(false);
    setCurrentConfidence(null);
    if (currentIdx < test.questions.length - 1) {
      setCurrentIdx((i) => i + 1);
    } else {
      setEndTime(Date.now());
      setPhase("results");
    }
  }

  function goPrev() {
    setShowExplanation(false);
    if (currentIdx > 0) setCurrentIdx((i) => i - 1);
  }

  function jumpTo(idx: number) {
    setShowExplanation(false);
    setCurrentIdx(idx);
  }

  function resetTest() {
    setPhase("config");
    setTest(null);
    setCurrentIdx(0);
    setAnswers(new Map());
    setShowExplanation(false);
  }

  function startReview() {
    setCurrentIdx(0);
    setShowExplanation(true);
    setPhase("review");
  }

  // ── Config Phase ──
  if (phase === "config") {
    return (
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2">
            <Play className="h-4.5 w-4.5 text-primary" />
            Full Practice Test
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            AI-generated test based on your weak areas and uploaded materials
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Difficulty Toggle */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Difficulty</label>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(DIFFICULTY_CONFIG) as Difficulty[]).map((d) => {
                const cfg = DIFFICULTY_CONFIG[d];
                const selected = difficulty === d;
                return (
                  <button
                    key={d}
                    onClick={() => setDifficulty(d)}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-xl border-2 p-3 transition-all text-center",
                      selected
                        ? `${cfg.bg} ring-2 ${cfg.ring} border-transparent`
                        : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700"
                    )}
                  >
                    <span className={cn(
                      "text-sm font-semibold",
                      selected ? cfg.color : "text-foreground"
                    )}>
                      {cfg.label}
                    </span>
                    <span className="text-[11px] text-muted-foreground leading-tight">
                      {cfg.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Question Count */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Questions</label>
            <div className="flex gap-2">
              {QUESTION_COUNTS.map((c) => (
                <button
                  key={c}
                  onClick={() => setQuestionCount(c)}
                  className={cn(
                    "flex-1 rounded-lg border-2 py-2 text-sm font-medium transition-all",
                    questionCount === c
                      ? "border-primary bg-primary/5 text-primary"
                      : "border-zinc-200 dark:border-zinc-800 text-muted-foreground hover:border-zinc-300 dark:hover:border-zinc-700"
                  )}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <Button onClick={generateTest} className="w-full gap-2" size="lg">
            <Sparkles className="h-4 w-4" />
            Generate {questionCount} {DIFFICULTY_CONFIG[difficulty].label} Questions
          </Button>
        </CardContent>
      </Card>
    );
  }

  // ── Loading Phase ──
  if (phase === "loading") {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-primary mb-4" />
          <p className="text-sm font-medium">Generating your practice test...</p>
          <p className="text-xs text-muted-foreground mt-1">
            Building {questionCount} {difficulty.toLowerCase()} questions from your materials
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!test || test.questions.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-16 gap-3">
          <p className="text-sm text-muted-foreground">
            Couldn&apos;t generate questions. Try a different difficulty or add more materials.
          </p>
          <Button variant="outline" onClick={resetTest}>Try again</Button>
        </CardContent>
      </Card>
    );
  }

  // ── Results Phase ──
  if (phase === "results") {
    const graded = [...answers.values()].filter((a) => a.isCorrect !== undefined);
    const correct = graded.filter((a) => a.isCorrect).length;
    const total = test.questions.length;
    const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
    const elapsed = Math.round((endTime - startTime) / 1000);
    const totalPoints = [...answers.values()].reduce((s, a) => s + (a.points ?? 0), 0);
    const minutes = Math.floor(elapsed / 60);
    const seconds = elapsed % 60;

    const topicBreakdown = new Map<string, { correct: number; total: number }>();
    for (const q of test.questions) {
      const entry = topicBreakdown.get(q.topic) ?? { correct: 0, total: 0 };
      entry.total++;
      const answer = answers.get(q.id);
      if (answer?.isCorrect) entry.correct++;
      topicBreakdown.set(q.topic, entry);
    }

    const dcfg = DIFFICULTY_CONFIG[test.difficulty as Difficulty] ?? DIFFICULTY_CONFIG.MEDIUM;

    return (
      <Card className="overflow-hidden">
        {/* Celebration gradient bar for good scores */}
        <div className={cn(
          "h-1.5",
          pct >= 80
            ? "bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-500"
            : pct >= 60
              ? "bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500"
              : "bg-gradient-to-r from-red-400 via-red-500 to-rose-500"
        )} />
        <CardContent className="py-8 space-y-6">
          {/* Score hero */}
          <div className="text-center space-y-2">
            {pct >= 80 && (
              <div className="mb-3 animate-in-scale">
                <span className="text-4xl">
                  {pct >= 90 ? "\uD83C\uDF89" : "\uD83C\uDF1F"}
                </span>
              </div>
            )}
            <div className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium",
              dcfg.bg, dcfg.color
            )}>
              {dcfg.label} difficulty
            </div>
            <p className={cn(
              "text-5xl font-bold tracking-tight animate-in-up",
              pct >= 80 ? "text-success" : pct >= 60 ? "text-warning" : "text-destructive"
            )}>
              {pct}%
            </p>
            <p className="text-lg text-muted-foreground">
              {correct}/{total} correct
            </p>
            <p className={cn(
              "text-sm font-bold tabular-nums",
              totalPoints >= 0 ? "text-success" : "text-destructive"
            )}>
              {totalPoints >= 0 ? "+" : ""}{totalPoints} points
            </p>
            <div className="flex items-center justify-center gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <Clock className="h-4 w-4" />
                {minutes}m {seconds}s
              </span>
              {test.materialSourceCount > 0 && (
                <span className="flex items-center gap-1">
                  <FileText className="h-4 w-4" />
                  {test.materialSourceCount} material{test.materialSourceCount !== 1 ? "s" : ""}
                </span>
              )}
            </div>
          </div>

          {/* Feedback message */}
          <div className={cn(
            "mx-auto max-w-md rounded-xl p-4 text-center text-sm",
            pct >= 80
              ? "bg-success/10 dark:bg-emerald-950 text-success dark:text-emerald-300"
              : pct >= 60
                ? "bg-warning/10 dark:bg-amber-950 text-warning dark:text-amber-300"
                : "bg-destructive/10 dark:bg-red-950 text-destructive dark:text-red-300"
          )}>
            {pct >= 90
              ? "Outstanding! You have a strong command of this material."
              : pct >= 80
                ? "Great work! A few areas to tighten up, but you're well prepared."
                : pct >= 60
                  ? "Solid effort. Review the topics below where you lost points."
                  : pct >= 40
                    ? "There's room to improve. Focus on the explanations for each missed question."
                    : "This material needs more review. Study the explanations carefully and try again."}
          </div>

          {/* Topic breakdown */}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold flex items-center gap-1.5">
              <BarChart3 className="h-4 w-4" />
              Topic Breakdown
            </h3>
            <div className="space-y-1.5">
              {[...topicBreakdown.entries()].map(([topic, stats]) => {
                const topicPct = stats.total > 0 ? (stats.correct / stats.total) * 100 : 0;
                return (
                  <div key={topic} className="flex items-center gap-3 text-sm">
                    <span className="flex-1 truncate">{topic}</span>
                    <div className="w-32 h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          topicPct >= 80 ? "bg-success" : topicPct >= 50 ? "bg-warning" : "bg-destructive"
                        )}
                        style={{ width: `${topicPct}%` }}
                      />
                    </div>
                    <span className="w-12 text-right text-xs text-muted-foreground">
                      {stats.correct}/{stats.total}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Button variant="outline" onClick={startReview} className="gap-1.5">
              <Target className="h-4 w-4" />
              Review Answers
            </Button>
            <Button onClick={resetTest} className="gap-1.5">
              <RotateCcw className="h-4 w-4" />
              New Test
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  // ── Active / Review Phase ──
  const question = test.questions[currentIdx];
  const answer = answers.get(question.id);
  const isAnswered = answer !== undefined;
  const isReview = phase === "review";
  const showExp = showExplanation && isAnswered;
  const dcfg = DIFFICULTY_CONFIG[test.difficulty as Difficulty] ?? DIFFICULTY_CONFIG.MEDIUM;
  // Feedback is only populated after the student submits this question,
  // so `correctIndex` is undefined until then — nothing leaks into the
  // DOM prematurely.
  const feedback = feedbackByQuestion.get(question.id);
  const correctIndex = feedback?.correctIndex;
  const correctAnswer = feedback?.correctAnswer;
  const explanation = feedback?.explanation;

  return (
    <Card>
      <CardContent className="space-y-4">
        {/* Header bar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-xs font-normal">
              {currentIdx + 1} / {test.questions.length}
            </Badge>
            <Badge className={cn("text-[10px]", dcfg.bg, dcfg.color)}>
              {dcfg.label}
            </Badge>
            {question.topic && (
              <Badge variant="secondary" className="text-xs font-normal">
                {question.topic}
              </Badge>
            )}
          </div>
          {!isReview && (
            <span className="text-xs text-muted-foreground">
              {answers.size}/{test.questions.length} answered
            </span>
          )}
          {isReview && (
            <Button variant="ghost" size="sm" onClick={resetTest} className="text-xs">
              New Test
            </Button>
          )}
        </div>

        {/* Question navigator dots */}
        <div className="flex gap-1 flex-wrap">
          {test.questions.map((q, i) => {
            const a = answers.get(q.id);
            const isCurrent = i === currentIdx;
            return (
              <button
                key={q.id}
                onClick={() => jumpTo(i)}
                className={cn(
                  "h-2.5 w-2.5 rounded-full transition-all",
                  isCurrent && "ring-2 ring-primary ring-offset-2 ring-offset-background",
                  a === undefined
                    ? "bg-zinc-200 dark:bg-zinc-700"
                    : a.isCorrect
                      ? "bg-success"
                      : a.isCorrect === false
                        ? "bg-destructive"
                        : "bg-warning"
                )}
                title={`Question ${i + 1}`}
              />
            );
          })}
        </div>

        {/* Question prompt */}
        <p className="text-sm font-medium leading-relaxed pt-1">{question.prompt}</p>

        {/* Confidence input */}
        {!isAnswered && !isReview && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">How confident are you?</p>
            <div className="flex flex-wrap gap-1.5">
              {[
                { v: 1, l: "Guessing", e: "\uD83C\uDFB2", c: "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700" },
                { v: 2, l: "Not sure", e: "\uD83D\uDE15", c: "bg-warning/10 dark:bg-amber-950 text-warning dark:text-amber-400 border-warning/30 dark:border-amber-800" },
                { v: 3, l: "Somewhat", e: "\uD83E\uDD14", c: "bg-info/10 dark:bg-blue-950 text-info dark:text-blue-400 border-info/30 dark:border-blue-800" },
                { v: 4, l: "Confident", e: "\uD83D\uDE0A", c: "bg-success/10 dark:bg-emerald-950 text-success dark:text-emerald-400 border-success/30 dark:border-emerald-800" },
                { v: 5, l: "Very confident", e: "\uD83E\uDD13", c: "bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-400 border-violet-200 dark:border-violet-800" },
              ].map((lvl) => {
                const isSelected = currentConfidence === lvl.v;
                return (
                  <button
                    key={lvl.v}
                    onClick={() => setCurrentConfidence(lvl.v)}
                    className={cn(
                      "rounded-full border px-2.5 py-1.5 text-[11px] font-medium transition-all inline-flex items-center gap-1",
                      isSelected
                        ? `${lvl.c} ring-2 ring-current scale-105 shadow-sm font-bold`
                        : `${lvl.c} opacity-60 hover:opacity-90`
                    )}
                  >
                    <span className="text-sm">{lvl.e}</span>
                    {lvl.l}
                    {isSelected && <CheckCircle2 className="h-3 w-3 ml-0.5" />}
                  </button>
                );
              })}
            </div>
            {currentConfidence === null && (
              <p className="text-[10px] text-muted-foreground italic">Rate your confidence before answering</p>
            )}
          </div>
        )}

        {/* Point feedback */}
        {isAnswered && answer?.points !== undefined && (
          <div className={cn(
            "flex items-center gap-2 rounded-lg px-3 py-2 text-sm",
            (answer.points ?? 0) >= 0
              ? "bg-success/10 dark:bg-emerald-950 border border-success/30 dark:border-emerald-800"
              : "bg-destructive/10 dark:bg-red-950 border border-destructive/30 dark:border-red-800"
          )}>
            <span className={cn(
              "font-bold tabular-nums",
              (answer.points ?? 0) >= 0 ? "text-success dark:text-emerald-300" : "text-destructive dark:text-red-300"
            )}>
              {(answer.points ?? 0) >= 0 ? "+" : ""}{answer.points} pts
            </span>
          </div>
        )}

        {/* Answer input — render mode decides T/F buttons, MC options, or text input */}
        {(() => {
          const mode = resolveRenderMode(question);
          const revealed = isAnswered || isReview;

          if (mode === "tf") {
            // Dedicated True/False buttons — large, side-by-side
            return (
              <div className="grid grid-cols-2 gap-3">
                {["True", "False"].map((label, i) => {
                  const isSelected = answer?.selectedIndex === i;
                  const isCorrectOption = correctIndex === i;
                  const isWrongSelected = revealed && isSelected && !isCorrectOption;
                  return (
                    <button
                      key={label}
                      onClick={() => selectAnswer(question.id, i)}
                      disabled={isAnswered || (!isReview && currentConfidence === null)}
                      className={cn(
                        "flex items-center justify-center gap-2 rounded-xl border-2 py-4 text-base font-semibold transition-all",
                        !revealed && isSelected && "border-primary bg-primary/5 ring-1 ring-primary/20",
                        !revealed && !isSelected && "border-border hover:border-primary/30 hover:bg-muted/30",
                        revealed && isCorrectOption && "border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20",
                        isWrongSelected && "border-red-500 bg-red-50 dark:bg-red-900/20",
                        revealed && !isCorrectOption && !isWrongSelected && "opacity-50",
                      )}
                    >
                      {label}
                      {revealed && isCorrectOption && <CheckCircle2 className="h-5 w-5 text-emerald-500" />}
                      {isWrongSelected && <XCircle className="h-5 w-5 text-red-500" />}
                    </button>
                  );
                })}
              </div>
            );
          }

          if (mode === "options") {
            // Multiple choice options
            return (
              <div className="space-y-2">
                {(question.options ?? []).map((option, i) => {
                  const isSelected = answer?.selectedIndex === i;
                  const isCorrect = correctIndex === i;
                  return (
                    <button
                      key={i}
                      onClick={() => selectAnswer(question.id, i)}
                      disabled={isAnswered || (!isReview && currentConfidence === null)}
                      className={cn(
                        "w-full text-left rounded-lg border p-3 text-sm transition-all",
                        revealed && isCorrect &&
                          "border-emerald-300 bg-success/10 dark:bg-emerald-950 dark:border-emerald-800",
                        revealed && isSelected && !isCorrect &&
                          "border-destructive/30 bg-destructive/10 dark:bg-red-950 dark:border-red-800",
                        !revealed && "hover:bg-muted/30 cursor-pointer",
                        !revealed && isSelected && "border-primary bg-primary/5"
                      )}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className={cn(
                          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                          revealed && isCorrect
                            ? "border-emerald-400 bg-success/10 text-success dark:bg-emerald-900 dark:text-emerald-300"
                            : revealed && isSelected && !isCorrect
                              ? "border-red-400 bg-destructive/10 text-destructive dark:bg-red-900 dark:text-red-300"
                              : "border-zinc-300 dark:border-zinc-600"
                        )}>
                          {revealed && isCorrect ? (
                            <CheckCircle2 className="h-4 w-4" />
                          ) : revealed && isSelected && !isCorrect ? (
                            <XCircle className="h-4 w-4" />
                          ) : (
                            String.fromCharCode(65 + i)
                          )}
                        </span>
                        <span>{option}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          }

          // Text input (SHORT_ANSWER / CONCEPT_CHECK)
          return (
            <TextAnswerInput
              answered={isAnswered}
              onSubmit={(text) => submitTextAnswer(question.id, text)}
              correctAnswer={isAnswered ? correctAnswer : undefined}
            />
          );
        })()}

        {/* Explanation (only after submit) */}
        {showExp && explanation && (
          <div className="rounded-lg border bg-muted/50 p-3 space-y-1.5 text-sm">
            <p className="font-medium text-foreground">Explanation</p>
            <p className="text-muted-foreground leading-relaxed">{explanation}</p>
            {question.sourceReference && (
              <p className="text-xs text-muted-foreground italic flex items-center gap-1">
                <FileText className="h-3 w-3" />
                From: {question.sourceReference}
              </p>
            )}
          </div>
        )}

        {/* Calibration feedback — surfaces inline immediately after each
            response so the student can recalibrate before the next question */}
        {showExp && calibrationFeedback.has(question.id) && (
          <CalibrationFeedbackPanel
            verdict={calibrationFeedback.get(question.id)!}
            trend={calibrationTrend}
          />
        )}

        {/* Navigation */}
        <div className="flex items-center justify-between pt-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={goPrev}
            disabled={currentIdx === 0}
            className="gap-1"
          >
            <ChevronLeft className="h-4 w-4" />
            Previous
          </Button>

          {isAnswered || isReview ? (
            currentIdx < test.questions.length - 1 ? (
              <Button size="sm" onClick={goNext} className="gap-1">
                Next
                <ChevronRight className="h-4 w-4" />
              </Button>
            ) : isReview ? (
              <Button size="sm" onClick={resetTest} className="gap-1">
                <RotateCcw className="h-4 w-4" />
                New Test
              </Button>
            ) : (
              <Button size="sm" onClick={goNext} className="gap-1">
                See Results
                <ArrowRight className="h-4 w-4" />
              </Button>
            )
          ) : (
            <span className="text-xs text-muted-foreground">
              {currentConfidence === null ? "Rate confidence first" : "Select an answer"}
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function TextAnswerInput({
  answered,
  onSubmit,
  correctAnswer,
}: {
  answered: boolean;
  onSubmit: (text: string) => void;
  correctAnswer?: string;
}) {
  const [text, setText] = useState("");

  return (
    <div className="space-y-2">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={answered}
        placeholder="Type your answer..."
        rows={3}
        className={cn(
          "w-full rounded-lg border p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/30",
          "bg-background",
          answered && "opacity-70"
        )}
      />
      {!answered && (
        <Button
          size="sm"
          onClick={() => {
            if (text.trim()) onSubmit(text.trim());
          }}
          disabled={!text.trim()}
        >
          Submit Answer
        </Button>
      )}
      {answered && correctAnswer && (
        <div className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm">
          <p className="font-medium text-success mb-1">Expected answer</p>
          <p className="text-muted-foreground">{correctAnswer}</p>
        </div>
      )}
    </div>
  );
}

// ── Calibration feedback panel ─────────────────────────────────────────────
//
// Shown inline immediately after each practice answer. Turns each response
// into a teaching moment by surfacing the student's calibration verdict
// and a coaching tip for next time.

function CalibrationFeedbackPanel({
  verdict,
  trend,
}: {
  verdict: CalibrationVerdict;
  trend: CalibrationTrend | null;
}) {
  const tone =
    verdict.verdict === "well_calibrated"
      ? {
          border: "border-success/30",
          bg: "bg-success/5",
          icon: <Sparkles className="h-3.5 w-3.5 text-success" />,
          label: "Calibrated",
          labelClass: "text-success",
        }
      : verdict.verdict === "overconfident"
      ? {
          border: "border-destructive/30",
          bg: "bg-destructive/5",
          icon: <Target className="h-3.5 w-3.5 text-destructive" />,
          label: "Overconfident",
          labelClass: "text-destructive",
        }
      : {
          border: "border-info/30",
          bg: "bg-info/5",
          icon: <Sparkles className="h-3.5 w-3.5 text-info" />,
          label: "Underconfident",
          labelClass: "text-info",
        };

  return (
    <div className={cn("rounded-lg border p-3 space-y-2 text-sm", tone.border, tone.bg)}>
      <div className="flex items-center gap-2">
        {tone.icon}
        <span className={cn("text-xs font-semibold uppercase tracking-wider", tone.labelClass)}>
          {tone.label}
        </span>
      </div>
      <p className="text-foreground/85 leading-relaxed">{verdict.message}</p>
      {verdict.tip && (
        <p className="text-xs text-muted-foreground leading-relaxed border-l-2 border-border pl-2.5">
          <span className="font-medium text-foreground/70">Tip:</span> {verdict.tip}
        </p>
      )}
      {trend && (
        <div className="pt-1 mt-1 border-t border-border/60">
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            {trend.direction === "improving" && "📈 "}
            {trend.direction === "declining" && "📉 "}
            {trend.message}
          </p>
        </div>
      )}
    </div>
  );
}
