"use client";

import { useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Flame } from "lucide-react";
import { cn } from "@/lib/utils";
import { useHaptic } from "@/hooks/use-haptic";
import { transitions } from "@/lib/motion/transitions";

/**
 * OnARollIndicator — Phase 10e.5.
 *
 * A *subtle* streak indicator that surfaces only when the student is
 * on a streak of 3+ consecutive correct answers. Per plan §5
 * "On a roll":
 *   - 1px tonal-accent line (here: a small chip with a flame icon)
 *   - cell-glow on each correct answer in the streak (delegated to
 *     the per-question OptionButton — out of scope for this component)
 *   - haptic pulse on the *transition* into a streak (2 → 3)
 *   - never a popup; never blocks input
 *
 * Renders nothing when streak < 3.
 *
 * Component is purely presentational; the parent passes the current
 * streak from `feedback.progress.currentStreak`.
 */
export function OnARollIndicator({
  streak,
  className,
}: {
  streak: number;
  className?: string;
}) {
  const haptic = useHaptic();
  const lastStreakRef = useRef<number>(streak);

  // Fire haptic on the *transition* into a streak of 3 — only once
  // per streak (don't re-fire on every render with streak >= 3).
  useEffect(() => {
    const prev = lastStreakRef.current;
    if (prev < 3 && streak >= 3) {
      haptic("level-up");
    }
    lastStreakRef.current = streak;
  }, [streak, haptic]);

  return (
    <AnimatePresence>
      {streak >= 3 && (
        <motion.div
          key="on-a-roll"
          {...transitions.streakBeat}
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.92 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-pill",
            "border border-momentum/30 bg-momentum-soft px-2.5 py-1",
            "text-[11px] font-semibold text-momentum-deep",
            className,
          )}
          role="status"
          aria-live="polite"
          aria-label={`On a roll — ${streak} in a row`}
        >
          <Flame className="h-3.5 w-3.5 text-momentum-deep" strokeWidth={2.4} />
          <span className="font-mono tabular-nums">{streak}</span>
          <span>in a row</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
