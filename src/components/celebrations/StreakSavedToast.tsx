"use client";

import { useEffect } from "react";
import { Flame } from "lucide-react";

/**
 * UX Wave 6 — Streak-saved toast.
 *
 * Appears bottom-left, slide-in from below, persists 4 seconds. Fires
 * the moment the back-end registers a midnight streak save. Spring
 * motion curve; reduced-motion users get a fade-only treatment.
 */

export function StreakSavedToast({
  days,
  onDone,
}: {
  days: number;
  onDone: () => void;
}) {
  useEffect(() => {
    const t = setTimeout(onDone, 4000);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <div className="fixed bottom-6 left-6 z-[60] pointer-events-none">
      <div
        className="rounded-pebble bg-surface-elevated/95 backdrop-blur-md shadow-depth-floating border border-momentum/30 px-5 py-3 flex items-center gap-3 min-w-[260px] animate-streak-slide"
        style={{ pointerEvents: "auto" }}
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-pill bg-momentum-soft text-momentum-deep">
          <Flame className="h-5 w-5" />
        </span>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-momentum-deep">
            Streak saved
          </p>
          <p className="text-sm font-bold text-ink-strong">
            {days} day{days === 1 ? "" : "s"} and counting
          </p>
        </div>
      </div>
      <style>{`
        @keyframes streak-slide {
          0%   { opacity: 0; transform: translateY(24px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        .animate-streak-slide {
          animation: streak-slide 340ms cubic-bezier(0.34, 1.56, 0.64, 1);
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-streak-slide {
            animation: streak-slide 200ms ease-out;
            transform: translateY(0);
          }
        }
      `}</style>
    </div>
  );
}
