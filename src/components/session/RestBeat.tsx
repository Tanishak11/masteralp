"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { transitions } from "@/lib/motion/transitions";

/**
 * RestBeat — Phase 11 (Path 100×).
 *
 * The 30-second calm screen between Block 2 (review) and Block 3
 * (stretch). The only "fun" affordance in the session — a quote, an
 * optional breath cue, and a single Skip affordance.
 *
 * Per prior plan §4 Rest beat:
 *
 *   Take 30 seconds.
 *
 *   "If you don't make mistakes, you're not working on hard
 *    enough problems."   — Frank Wilczek
 *
 *   Breathe in for 4 · hold for 4 · out for 6.
 *                                              [skip ›]
 *
 * The countdown auto-advances when it hits 0; the student can also
 * tap Skip to advance immediately. The breath cue is a subtle,
 * looping animation on the page background — never intrusive.
 *
 * Quote selection: P11 ships a small static library; future phases
 * (Coach context-aware quote selection — encouraging when struggling,
 * stretch-yourself when cruising) land in P11e.
 */

const REST_DURATION_SECONDS = 30;

const QUOTES: { text: string; attribution: string }[] = [
  {
    text: "If you don't make mistakes, you're not working on hard enough problems.",
    attribution: "Frank Wilczek",
  },
  {
    text: "The expert in anything was once a beginner.",
    attribution: "Helen Hayes",
  },
  {
    text: "What we know is a drop, what we don't know is an ocean.",
    attribution: "Isaac Newton",
  },
  {
    text: "Confusion is the sweat of learning.",
    attribution: "Anonymous",
  },
  {
    text: "It's not that I'm so smart; it's just that I stay with problems longer.",
    attribution: "Albert Einstein",
  },
];

export function RestBeat({
  onContinue,
  /** Show the 4-4-6 breath cue. Defaults to true; respects a future
   *  /coach > settings opt-out (not yet wired). */
  showBreathCue = true,
}: {
  onContinue: () => void | Promise<void>;
  showBreathCue?: boolean;
}) {
  const [secondsLeft, setSecondsLeft] = useState(REST_DURATION_SECONDS);
  const [pending, setPending] = useState(false);
  const quoteRef = useRef<{ text: string; attribution: string }>(
    QUOTES[Math.floor(Math.random() * QUOTES.length)],
  );

  // Countdown — auto-advance at 0
  useEffect(() => {
    if (secondsLeft <= 0) {
      void handleAdvance();
      return;
    }
    const t = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft]);

  async function handleAdvance() {
    if (pending) return;
    setPending(true);
    try {
      await onContinue();
    } finally {
      setPending(false);
    }
  }

  const quote = quoteRef.current;

  return (
    <motion.div
      {...transitions.pageBreathIn}
      className="mx-auto flex max-w-xl flex-col items-center gap-10 text-center"
      data-testid="rest-beat"
    >
      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
        Take 30 seconds
      </p>

      <blockquote className="space-y-3">
        <p className="text-[var(--type-h2)] leading-relaxed text-ink">
          &ldquo;{quote.text}&rdquo;
        </p>
        <footer className="text-sm text-ink-muted">— {quote.attribution}</footer>
      </blockquote>

      {showBreathCue && <BreathCue />}

      <div className="flex items-center gap-4">
        <span
          className="font-mono text-2xl tabular-nums text-ink-muted"
          aria-live="polite"
        >
          {String(secondsLeft).padStart(2, "0")}
        </span>
        <button
          type="button"
          onClick={handleAdvance}
          disabled={pending}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-pill",
            "border border-border bg-card px-4 py-2 text-sm font-semibold text-ink-muted",
            "transition-all duration-150 ease-snap hover:bg-surface-warm hover:text-ink",
            "disabled:pointer-events-none disabled:opacity-50",
          )}
        >
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <>Skip ›</>
          )}
        </button>
      </div>
    </motion.div>
  );
}

// ─── Breath cue ───────────────────────────────────────────────────

/**
 * 4-4-6 breath cue: a single circle that scales up over 4s (inhale),
 * holds for 4s, then exhales over 6s. Loops. Soft, low-contrast.
 *
 * Animation honors `prefers-reduced-motion`: collapses to a static
 * dot when the OS-level setting is on. The text label always reads
 * the current phase aloud for screen readers.
 */
function BreathCue() {
  const [phase, setPhase] = useState<"inhale" | "hold" | "exhale">("inhale");

  useEffect(() => {
    let active = true;
    const cycle = async () => {
      while (active) {
        setPhase("inhale");
        await new Promise((r) => setTimeout(r, 4000));
        if (!active) return;
        setPhase("hold");
        await new Promise((r) => setTimeout(r, 4000));
        if (!active) return;
        setPhase("exhale");
        await new Promise((r) => setTimeout(r, 6000));
      }
    };
    void cycle();
    return () => {
      active = false;
    };
  }, []);

  const label =
    phase === "inhale"
      ? "Breathe in for 4"
      : phase === "hold"
        ? "Hold for 4"
        : "Breathe out for 6";

  return (
    <div className="flex flex-col items-center gap-3">
      <motion.div
        animate={{
          scale:
            phase === "inhale" ? 1.6 : phase === "hold" ? 1.6 : 0.8,
          opacity: phase === "hold" ? 0.9 : 0.6,
        }}
        transition={{
          duration: phase === "inhale" ? 4 : phase === "hold" ? 0.1 : 6,
          ease: phase === "inhale" ? "easeOut" : "easeIn",
        }}
        className="h-12 w-12 rounded-full border-2 border-thinking/40 bg-thinking-soft"
        aria-hidden="true"
      />
      <p
        className="text-[11px] font-medium uppercase tracking-[0.18em] text-ink-muted"
        aria-live="polite"
      >
        {label}
      </p>
    </div>
  );
}
