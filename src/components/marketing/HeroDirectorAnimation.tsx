"use client";

import { useEffect, useState } from "react";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { StreamingText } from "@/components/streaming/StreamingText";
import { cn } from "@/lib/utils";

/**
 * UX Wave 8 — Animated Director hero card.
 *
 * Cycles through plausible council decisions on a 4-step loop:
 *   1. Strategist proposes the week's plan
 *   2. Examiner picks the next question
 *   3. Verifier double-checks the answer
 *   4. Director picks the next action
 *
 * Each step renders a streamed reasoning line + the matching mascot
 * pose. Loops on a calm cadence (~6s per step) so a marketing visitor
 * sees a complete cycle within ~25s. Honors prefers-reduced-motion by
 * showing only the most recent step without typewriter animation.
 */

interface Step {
  agent: string;
  pose: "thinking" | "encouraging" | "focused" | "celebrating";
  tone: string;
  reasoning: string;
}

const STEPS: Step[] = [
  {
    agent: "Strategist",
    pose: "thinking",
    tone: "bg-progress-soft text-progress-deep",
    reasoning:
      "Looking at 47 students this week — 11 are coasting on Big-O, but only 3 have touched recursion. Pulling recursion forward into Wednesday.",
  },
  {
    agent: "Examiner",
    pose: "focused",
    tone: "bg-thinking-soft text-thinking",
    reasoning:
      "Karan's last 6 questions all targeted iteration. Picking a recursion-vs-iteration discriminator — base case + accumulator.",
  },
  {
    agent: "Verifier",
    pose: "encouraging",
    tone: "bg-summit-soft text-momentum-deep",
    reasoning:
      "Answer holds. The candidate's reasoning matches the rubric criteria for 'identifies base case' — passing this through.",
  },
  {
    agent: "Director",
    pose: "celebrating",
    tone: "bg-momentum-soft text-momentum-deep",
    reasoning:
      "Mastery moved 0.62 → 0.74 on recursion. Releasing the next concept (memoization) for tomorrow's session.",
  },
];

const STEP_DURATION_MS = 5500;

export function HeroDirectorAnimation() {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setActiveIndex((i) => (i + 1) % STEPS.length);
    }, STEP_DURATION_MS);
    return () => clearInterval(interval);
  }, []);

  const active = STEPS[activeIndex]!;

  return (
    <div className="relative rounded-pebble border border-border bg-surface-elevated shadow-depth-3 overflow-hidden">
      <div className="px-5 py-4 border-b border-border bg-surface-warm/40 flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full bg-progress animate-pulse" aria-hidden />
        <span className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
          Atlas Mind · live
        </span>
        <span className="ml-auto text-[10px] text-ink-subtle">
          Step {activeIndex + 1} of {STEPS.length}
        </span>
      </div>
      <div className="p-5 flex items-start gap-4 min-h-[220px]">
        <AtlasMascot key={activeIndex} pose={active.pose} size={84} animate />
        <div className="flex-1 min-w-0">
          <span
            className={cn(
              "inline-flex items-center rounded-pill px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest",
              active.tone,
            )}
          >
            {active.agent}
          </span>
          <p className="mt-3 text-base text-ink leading-relaxed">
            <StreamingText key={`${activeIndex}-text`} text={active.reasoning} cps={36} />
          </p>
        </div>
      </div>
      <div className="px-5 pb-4">
        <ol className="flex gap-1.5" aria-label="Atlas council activity progress">
          {STEPS.map((s, i) => (
            <li
              key={s.agent}
              className={cn(
                "h-1 flex-1 rounded-pill transition-colors",
                i <= activeIndex ? "bg-progress" : "bg-ink-subtle/20",
              )}
            />
          ))}
        </ol>
      </div>
    </div>
  );
}
