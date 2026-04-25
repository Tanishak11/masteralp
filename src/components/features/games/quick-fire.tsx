"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Zap, Trophy, RotateCcw, Clock, X, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface QuickFireQuestion {
  term: string;
  correctDefinition: string;
  options: string[];
}

interface QuickFireProps {
  questions: QuickFireQuestion[];
  topicName: string;
  timePerQuestion?: number;
  onComplete?: (stats: { correct: number; total: number; avgTime: number }) => void;
  onClose?: () => void;
}

export function QuickFire({
  questions,
  topicName,
  timePerQuestion = 10,
  onComplete,
  onClose,
}: QuickFireProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(timePerQuestion);
  const [selected, setSelected] = useState<number | null>(null);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [gameComplete, setGameComplete] = useState(false);
  const [totalTime, setTotalTime] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval>>(undefined);

  const current = questions[currentIndex];

  const handleSelect = useCallback(
    (optionIndex: number) => {
      if (selected !== null) return;
      clearInterval(timerRef.current);

      const correct =
        optionIndex >= 0 &&
        current.options[optionIndex] === current.correctDefinition;

      setSelected(optionIndex);
      setIsCorrect(correct);
      setTotalTime((t) => t + (timePerQuestion - timeLeft));
      if (correct) setScore((s) => s + 1);

      // Auto-advance after showing result
      setTimeout(() => {
        if (currentIndex + 1 >= questions.length) {
          setGameComplete(true);
          onComplete?.({
            correct: score + (correct ? 1 : 0),
            total: questions.length,
            avgTime: Math.round(
              (totalTime + (timePerQuestion - timeLeft)) / questions.length,
            ),
          });
        } else {
          setCurrentIndex((i) => i + 1);
          setSelected(null);
          setIsCorrect(null);
          setTimeLeft(timePerQuestion);
        }
      }, 1200);
    },
    [
      selected,
      current,
      currentIndex,
      questions.length,
      timePerQuestion,
      timeLeft,
      score,
      totalTime,
      onComplete,
    ],
  );

  // Timer countdown — declared after handleSelect so the closure references
  // the correct binding (otherwise the linter flags a TDZ violation).
  useEffect(() => {
    if (gameComplete || selected !== null) return;

    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          // Time's up — auto-advance
          clearInterval(timerRef.current);
          handleSelect(-1); // -1 = timeout
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timerRef.current);
  }, [currentIndex, gameComplete, selected, handleSelect]);

  const resetGame = () => {
    setCurrentIndex(0);
    setScore(0);
    setTimeLeft(timePerQuestion);
    setSelected(null);
    setIsCorrect(null);
    setGameComplete(false);
    setTotalTime(0);
  };

  if (questions.length === 0 || !current) return null;

  const timerPct = (timeLeft / timePerQuestion) * 100;

  return (
    <div className="rounded-2xl border bg-card overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b bg-gradient-to-r from-amber-500/5 to-orange-500/5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10">
            <Zap className="h-5 w-5 text-amber-500" />
          </div>
          <div>
            <h3 className="font-semibold text-sm">Quick Fire</h3>
            <p className="text-[11px] text-muted-foreground">{topicName}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {!gameComplete && (
            <span className="text-xs font-medium tabular-nums">
              {currentIndex + 1}/{questions.length}
            </span>
          )}
          {onClose && (
            <button
              onClick={onClose}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="p-5">
        <AnimatePresence mode="wait">
          {gameComplete ? (
            <motion.div
              key="complete"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="py-6 text-center space-y-4"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/10 mx-auto">
                <Trophy className="h-8 w-8 text-amber-500" />
              </div>
              <div>
                <h4 className="text-lg font-bold">
                  {score}/{questions.length}
                </h4>
                <p className="text-sm text-muted-foreground mt-1">
                  {score === questions.length
                    ? "Perfect score!"
                    : score >= questions.length * 0.7
                      ? "Great job!"
                      : "Keep practicing!"}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Avg {Math.round(totalTime / questions.length)}s per question
                </p>
              </div>
              <Button onClick={resetGame} variant="outline" size="sm">
                <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                Play again
              </Button>
            </motion.div>
          ) : (
            <motion.div
              key={`q-${currentIndex}`}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.2 }}
              className="space-y-4"
            >
              {/* Timer bar */}
              <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                <motion.div
                  className={cn(
                    "h-full rounded-full transition-colors",
                    timerPct > 50
                      ? "bg-emerald-500"
                      : timerPct > 25
                        ? "bg-amber-500"
                        : "bg-rose-500",
                  )}
                  initial={{ width: "100%" }}
                  animate={{ width: `${timerPct}%` }}
                  transition={{ duration: 0.3 }}
                />
              </div>

              {/* Term */}
              <div className="text-center py-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  What does this mean?
                </p>
                <p className="text-xl font-bold">{current.term}</p>
              </div>

              {/* Options */}
              <div className="grid gap-2">
                {current.options.map((option, i) => {
                  const isSelected = selected === i;
                  const isAnswer =
                    option === current.correctDefinition;
                  const showResult = selected !== null;

                  return (
                    <button
                      key={i}
                      onClick={() => handleSelect(i)}
                      disabled={selected !== null}
                      className={cn(
                        "w-full rounded-xl border-2 px-4 py-3 text-left text-sm transition-all",
                        showResult && isAnswer
                          ? "border-emerald-400 bg-emerald-50 dark:bg-emerald-950/30"
                          : showResult && isSelected && !isAnswer
                            ? "border-rose-400 bg-rose-50 dark:bg-rose-950/30"
                            : showResult
                              ? "border-border opacity-50"
                              : "border-border hover:border-primary/40 hover:bg-muted/30 cursor-pointer",
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <span className="flex-1">{option}</span>
                        {showResult && isAnswer && (
                          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                        )}
                        {showResult && isSelected && !isAnswer && (
                          <XCircle className="h-4 w-4 text-rose-500 shrink-0" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Timeout indicator */}
              {selected === -1 && (
                <p className="text-center text-sm text-rose-500 font-medium">
                  <Clock className="h-3.5 w-3.5 inline mr-1" />
                  Time&apos;s up!
                </p>
              )}

              {/* Score */}
              <div className="flex items-center justify-center gap-1 pt-1">
                {Array.from({ length: questions.length }).map((_, i) => (
                  <div
                    key={i}
                    className={cn(
                      "h-1.5 w-6 rounded-full transition-colors",
                      i < currentIndex
                        ? i < score
                          ? "bg-emerald-500"
                          : "bg-rose-400"
                        : i === currentIndex
                          ? "bg-primary"
                          : "bg-muted",
                    )}
                  />
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
