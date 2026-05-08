"use client";

/**
 * UX Wave 6 — Onboarding progress dots.
 *
 * Minimal radial-dot progress affordance. Replaces the prior horizontal
 * stepper because dots scale better on mobile + read calmer with the
 * mascot-narrated cadence.
 */
export function OnboardingProgress({
  total,
  current,
}: {
  total: number;
  current: number;
}) {
  return (
    <ol
      className="flex items-center justify-center gap-2"
      aria-label={`Step ${current + 1} of ${total}`}
    >
      {Array.from({ length: total }).map((_, i) => {
        const isActive = i === current;
        const isDone = i < current;
        return (
          <li
            key={i}
            className={`h-2 rounded-pill transition-all ${
              isActive
                ? "w-8 bg-progress"
                : isDone
                  ? "w-2 bg-progress-deep/70"
                  : "w-2 bg-ink-subtle/30"
            }`}
            aria-current={isActive ? "step" : undefined}
          />
        );
      })}
    </ol>
  );
}
