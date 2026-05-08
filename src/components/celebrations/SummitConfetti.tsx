"use client";

import { useEffect, useMemo } from "react";

/**
 * UX Wave 6 — Reusable summit confetti.
 *
 * Particle burst rendered as colored absolute-positioned divs falling
 * from above with mild rotation. ~24 particles, 1.6s lifespan, then
 * onDone. `variant="inline"` shrinks to fit a parent container (used
 * by LevelUpSparkle as a backdrop). Fully no-op under
 * prefers-reduced-motion.
 */

const COLORS = [
  "var(--accent-progress)",
  "var(--accent-momentum)",
  "var(--accent-summit)",
  "var(--accent-thinking)",
  "var(--accent-spark)",
];

export function SummitConfetti({
  onDone,
  variant = "viewport",
}: {
  onDone: () => void;
  variant?: "viewport" | "inline";
}) {
  const particles = useMemo(
    () =>
      Array.from({ length: variant === "inline" ? 12 : 28 }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        delay: Math.random() * 240,
        duration: 1100 + Math.random() * 700,
        rotate: Math.random() * 360,
        color: COLORS[i % COLORS.length],
        size: 6 + Math.floor(Math.random() * 6),
      })),
    [variant],
  );

  useEffect(() => {
    const longest = particles.reduce(
      (acc, p) => Math.max(acc, p.delay + p.duration),
      0,
    );
    const t = setTimeout(onDone, longest + 200);
    return () => clearTimeout(t);
  }, [particles, onDone]);

  const containerClass =
    variant === "viewport"
      ? "fixed inset-x-0 top-0 z-[55] pointer-events-none h-[60vh]"
      : "absolute inset-0 pointer-events-none";

  return (
    <div className={containerClass} aria-hidden>
      {particles.map((p) => (
        <span
          key={p.id}
          className="absolute top-0 block animate-summit-fall"
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.size * 1.6,
            background: p.color,
            borderRadius: 1,
            transform: `rotate(${p.rotate}deg)`,
            animationDelay: `${p.delay}ms`,
            animationDuration: `${p.duration}ms`,
          }}
        />
      ))}
      <style>{`
        @keyframes summit-fall {
          0%   { opacity: 0; transform: translateY(-20vh) rotate(0deg); }
          15%  { opacity: 1; }
          100% { opacity: 0; transform: translateY(80vh) rotate(540deg); }
        }
        .animate-summit-fall {
          animation: summit-fall ease-out forwards;
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-summit-fall { animation: none; opacity: 0; }
        }
      `}</style>
    </div>
  );
}
