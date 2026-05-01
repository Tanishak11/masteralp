"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { announceCelebration } from "@/components/layout/sr-announcer";
import { usePreferences } from "@/hooks/use-preferences";
import { useSound } from "@/hooks/use-sound";
import { useHaptic } from "@/hooks/use-haptic";
import { LevelUpSparkle } from "./LevelUpSparkle";
import { SummitConfetti } from "./SummitConfetti";
import { StreakSavedToast } from "./StreakSavedToast";

/**
 * UX Wave 6 — Celebrations queue + provider.
 *
 * Three non-modal celebration kinds: level-up sparkle, summit-flag
 * confetti (only on level 4→5 per the W6 spec), and the streak-saved
 * toast that fires on midnight save. All celebrations:
 *  - run on a Spring motion curve
 *  - are queued so two events fired in the same tick play in order
 *  - respect prefs.reducedMotion AND the OS prefers-reduced-motion
 *    media query (announcer-only when motion is suppressed)
 *  - announce themselves via SR live region for assistive tech parity
 */

export type CelebrationEvent =
  | { kind: "level-up"; level: number; detail?: string }
  | { kind: "summit"; detail?: string }
  | { kind: "streak-saved"; days: number };

interface CelebrationContextValue {
  celebrate: (event: CelebrationEvent) => void;
}

const CelebrationContext = createContext<CelebrationContextValue>({
  celebrate: () => {},
});

export function useCelebrate() {
  return useContext(CelebrationContext).celebrate;
}

export function CelebrationProvider({ children }: { children: ReactNode }) {
  const { preferences } = usePreferences();
  const playSound = useSound();
  const triggerHaptic = useHaptic();
  const [queue, setQueue] = useState<CelebrationEvent[]>([]);
  const reducedMotion = preferences?.reducedMotion ?? false;

  const dequeue = useCallback(() => {
    setQueue((q) => q.slice(1));
  }, []);

  const celebrate = useCallback(
    (event: CelebrationEvent) => {
      const detail =
        event.kind === "level-up"
          ? `level ${event.level}`
          : event.kind === "streak-saved"
            ? `${event.days}-day streak`
            : (event.detail ?? "summit");
      announceCelebration(
        event.kind === "level-up" ? "level-up" : event.kind === "streak-saved" ? "streak-saved" : "summit",
        detail,
      );
      // UX Wave 7 — sound + haptic accompaniment. Sound respects mute
      // (separate axis from motion); haptics respect hapticsEnabled.
      if (event.kind === "level-up") {
        playSound("level-up");
        triggerHaptic("level-up");
      } else if (event.kind === "summit") {
        playSound("mastery-up");
        triggerHaptic("level-up");
      } else if (event.kind === "streak-saved") {
        playSound("streak-save");
        triggerHaptic("correct");
      }
      // When motion is suppressed, the announcer alone IS the celebration.
      if (reducedMotion || prefersReducedMotion()) return;
      setQueue((q) => [...q, event]);
    },
    [reducedMotion, playSound, triggerHaptic],
  );

  const value = useMemo(() => ({ celebrate }), [celebrate]);
  const active = queue[0];

  return (
    <CelebrationContext.Provider value={value}>
      {children}
      {active?.kind === "level-up" && (
        <LevelUpSparkle
          level={active.level}
          fireConfetti={active.level >= 5 && active.level - 1 < 5}
          onDone={dequeue}
        />
      )}
      {active?.kind === "summit" && <SummitConfetti onDone={dequeue} />}
      {active?.kind === "streak-saved" && (
        <StreakSavedToast days={active.days} onDone={dequeue} />
      )}
    </CelebrationContext.Provider>
  );
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
