"use client";

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Brain, Trophy, RotateCcw, Clock, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface MemoryCard {
  id: string;
  content: string;
  type: "term" | "definition";
  pairId: string;
}

interface MemoryMatchProps {
  pairs: Array<{ term: string; definition: string }>;
  topicName: string;
  onComplete?: (stats: { time: number; moves: number; perfect: boolean }) => void;
  onClose?: () => void;
}

export function MemoryMatch({ pairs, topicName, onComplete, onClose }: MemoryMatchProps) {
  const gamePairs = pairs.slice(0, 6); // Max 6 pairs = 12 cards

  const [cards, setCards] = useState<MemoryCard[]>([]);
  const [flipped, setFlipped] = useState<string[]>([]);
  const [matched, setMatched] = useState<Set<string>>(new Set());
  const [moves, setMoves] = useState(0);
  const [startTime] = useState(Date.now());
  const [gameComplete, setGameComplete] = useState(false);
  const [shakeCard, setShakeCard] = useState<string | null>(null);

  // Initialize shuffled cards
  useEffect(() => {
    const allCards: MemoryCard[] = [];
    gamePairs.forEach((pair, i) => {
      allCards.push({
        id: `term-${i}`,
        content: pair.term,
        type: "term",
        pairId: `pair-${i}`,
      });
      allCards.push({
        id: `def-${i}`,
        content: pair.definition,
        type: "definition",
        pairId: `pair-${i}`,
      });
    });
    // Fisher-Yates shuffle
    for (let i = allCards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [allCards[i], allCards[j]] = [allCards[j], allCards[i]];
    }
    setCards(allCards);
  }, [gamePairs.length]);

  const handleFlip = useCallback(
    (cardId: string) => {
      if (flipped.length >= 2) return;
      if (flipped.includes(cardId)) return;
      if (matched.has(cardId)) return;

      const newFlipped = [...flipped, cardId];
      setFlipped(newFlipped);

      if (newFlipped.length === 2) {
        setMoves((m) => m + 1);
        const [first, second] = newFlipped;
        const card1 = cards.find((c) => c.id === first)!;
        const card2 = cards.find((c) => c.id === second)!;

        if (card1.pairId === card2.pairId && card1.type !== card2.type) {
          // Match!
          setTimeout(() => {
            setMatched((prev) => new Set([...prev, first, second]));
            setFlipped([]);

            // Check if game is complete
            if (matched.size + 2 === cards.length) {
              setGameComplete(true);
              const elapsed = Math.round((Date.now() - startTime) / 1000);
              onComplete?.({
                time: elapsed,
                moves: moves + 1,
                perfect: moves + 1 === gamePairs.length,
              });
            }
          }, 600);
        } else {
          // No match — shake and flip back
          setShakeCard(second);
          setTimeout(() => {
            setShakeCard(null);
            setFlipped([]);
          }, 800);
        }
      }
    },
    [flipped, matched, cards, moves, startTime, gamePairs.length, onComplete],
  );

  const resetGame = () => {
    setFlipped([]);
    setMatched(new Set());
    setMoves(0);
    setGameComplete(false);
    setShakeCard(null);
    // Re-shuffle
    const shuffled = [...cards];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    setCards(shuffled);
  };

  const elapsed = Math.round((Date.now() - startTime) / 1000);

  if (cards.length === 0) return null;

  return (
    <div className="rounded-2xl border bg-card overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b bg-gradient-to-r from-violet-500/5 to-indigo-500/5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/10">
            <Brain className="h-5 w-5 text-violet-500" />
          </div>
          <div>
            <h3 className="font-semibold text-sm">Memory Match</h3>
            <p className="text-[11px] text-muted-foreground">{topicName}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock className="h-3.5 w-3.5" />
            <span className="tabular-nums">{moves} moves</span>
          </div>
          {onClose && (
            <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Game grid */}
      <div className="p-4">
        <AnimatePresence mode="wait">
          {gameComplete ? (
            <motion.div
              key="complete"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="py-8 text-center space-y-4"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/10 mx-auto">
                <Trophy className="h-8 w-8 text-emerald-500" />
              </div>
              <div>
                <h4 className="text-lg font-bold">All matched!</h4>
                <p className="text-sm text-muted-foreground mt-1">
                  {moves} moves
                  {moves === gamePairs.length && (
                    <span className="text-emerald-500 font-medium"> — Perfect!</span>
                  )}
                </p>
              </div>
              <Button onClick={resetGame} variant="outline" size="sm">
                <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                Play again
              </Button>
            </motion.div>
          ) : (
            <motion.div
              key="grid"
              className={cn(
                "grid gap-2",
                cards.length <= 8 ? "grid-cols-4" : "grid-cols-4 sm:grid-cols-6",
              )}
            >
              {cards.map((card) => {
                const isFlipped = flipped.includes(card.id) || matched.has(card.id);
                const isMatched = matched.has(card.id);
                const isShaking = shakeCard === card.id;

                return (
                  <motion.button
                    key={card.id}
                    onClick={() => handleFlip(card.id)}
                    disabled={isFlipped || isMatched}
                    animate={
                      isShaking
                        ? { x: [0, -4, 4, -4, 4, 0] }
                        : {}
                    }
                    transition={{ duration: 0.3 }}
                    className={cn(
                      "relative aspect-[3/4] rounded-xl border-2 transition-all duration-300 cursor-pointer text-xs p-2 flex items-center justify-center text-center leading-tight",
                      isMatched
                        ? "border-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 opacity-60"
                        : isFlipped
                          ? card.type === "term"
                            ? "border-violet-400 bg-violet-50 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300"
                            : "border-sky-400 bg-sky-50 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300"
                          : "border-border bg-muted/30 hover:border-primary/30 hover:bg-muted/50 text-transparent",
                    )}
                  >
                    {isFlipped ? (
                      <span className="font-medium">{card.content}</span>
                    ) : (
                      <Sparkles className="h-4 w-4 text-muted-foreground/30" />
                    )}
                    {isFlipped && !isMatched && (
                      <span
                        className={cn(
                          "absolute top-1 right-1.5 text-[8px] font-bold uppercase tracking-wider",
                          card.type === "term"
                            ? "text-violet-400"
                            : "text-sky-400",
                        )}
                      >
                        {card.type === "term" ? "T" : "D"}
                      </span>
                    )}
                  </motion.button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Footer hint */}
      {!gameComplete && (
        <div className="px-5 pb-4 text-center">
          <p className="text-[10px] text-muted-foreground">
            Match each <span className="text-violet-500 font-medium">term</span> with its{" "}
            <span className="text-sky-500 font-medium">definition</span>
          </p>
        </div>
      )}
    </div>
  );
}
