"use client";

import { useEffect } from "react";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { SummitConfetti } from "./SummitConfetti";

/**
 * UX Wave 6 — Non-modal level-up sparkle.
 *
 * Bottom-right floating panel, Spring motion curve, mascot in
 * `summit-flag` pose. Confetti only triggers when fireConfetti is true
 * (per spec, level 4→5 transition). Auto-dismisses after 3.2 seconds.
 */

export function LevelUpSparkle({
  level,
  fireConfetti,
  onDone,
}: {
  level: number;
  fireConfetti?: boolean;
  onDone?: () => void;
}) {
  useEffect(() => {
    const t = setTimeout(() => {
      onDone?.();
    }, 3200);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <div
      className="fixed bottom-6 right-6 z-[60] pointer-events-none"
      aria-hidden
    >
      <div
        className="relative rounded-pebble bg-surface-elevated/95 backdrop-blur-md shadow-depth-floating border border-border px-5 py-4 flex items-center gap-3 min-w-[260px] animate-level-up"
        style={{ pointerEvents: "auto" }}
      >
        <AtlasMascot pose="summit-flag" size={56} animate />
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-momentum-deep">
            Level up
          </p>
          <p className="text-base font-bold text-ink-strong">Level {level}</p>
        </div>
        {fireConfetti && (
          <div className="absolute inset-0 -z-10 overflow-hidden rounded-pebble">
            <SummitConfetti onDone={() => undefined} variant="inline" />
          </div>
        )}
      </div>
      <style>{`
        @keyframes level-up-pop {
          0%   { opacity: 0; transform: translateY(20px) scale(0.85); }
          55%  { opacity: 1; transform: translateY(-3px) scale(1.04); }
          85%  { transform: translateY(0) scale(1); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        .animate-level-up {
          animation: level-up-pop 460ms cubic-bezier(0.34, 1.56, 0.64, 1);
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-level-up { animation: none; }
        }
      `}</style>
    </div>
  );
}
