/**
 * Motion — named transition presets for Framer Motion.
 *
 * Components must reference these by name. No ad-hoc `transition={}`
 * objects in component files. This is the only place motion is tuned.
 *
 * Rules:
 * - Every transition either runs in <300ms or is interruptible.
 * - All values mirror the CSS variables in `globals.css`
 *   (`--motion-snap`, `--motion-ease`, `--motion-spring`, `--motion-anticipate`)
 *   so CSS-driven and JS-driven motion stay in lockstep.
 * - Reduced motion is honored automatically by Framer Motion when
 *   `prefers-reduced-motion: reduce` is set; we still avoid Y/scale
 *   in the named presets that are most likely to trip vestibular issues.
 *
 * See plan §9 (Motion Choreography) for the design rationale.
 */

import type { Transition, TargetAndTransition, Variants } from 'framer-motion';

// ─── Spring/ease library ─────────────────────────────────────────

export const easings = {
  /** Immediate, decisive — for tap responses, button presses. */
  decisive: { type: 'spring', stiffness: 700, damping: 35 } as const,
  /** Standard ease, ~240ms — for most fades and small Y moves. */
  ease: { duration: 0.24, ease: [0.4, 0, 0.2, 1] } as const,
  /** Snap — for "this just appeared" moments. CSS --motion-snap. */
  snap: { duration: 0.16, ease: [0.2, 0, 0, 1] } as const,
  /** Default playful spring — for cards, sheets, slides. */
  spring: { type: 'spring', stiffness: 200, damping: 30 } as const,
  /** Slight overshoot — for confidence ticks, streak beats. */
  anticipate: { type: 'spring', stiffness: 380, damping: 22 } as const,
  /** Slow, watery — for context shifts (Map camera, drawers). */
  liquid: { type: 'spring', stiffness: 100, damping: 22, mass: 1 } as const,
  /** Calm fade — for "let me digest this" moments (wrong answer dim). */
  exhale: { duration: 1.2, ease: [0.16, 1, 0.3, 1] } as const,
} satisfies Record<string, Transition>;

// ─── Named transitions ───────────────────────────────────────────
// Components import `transitions.heroEnter` and pass to motion props.
// Pattern: { initial, animate, exit, transition }.

type NamedTransition = {
  initial?: TargetAndTransition;
  animate?: TargetAndTransition;
  exit?: TargetAndTransition;
  transition?: Transition;
};

export const transitions: Record<string, NamedTransition> = {
  /**
   * Hero copy → body → start button (3-beat stagger ~80ms).
   * Used: Path/Today on first daily visit only (subsequent visits load instantly).
   */
  heroEnter: {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    transition: easings.ease,
  },

  /**
   * Question rises 8px, Analysis Card unfolds beneath via shared `layoutId`.
   * Used: per-question reveal in /session.
   */
  cardLift: {
    initial: { opacity: 0, y: -8 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -8 },
    transition: easings.spring,
  },

  /**
   * Wrong answer dims to 40% opacity over 1.2s — the "exhale" moment.
   * The right answer pulses once. Both happen before the Analysis Card slides up.
   */
  exhale: {
    initial: { opacity: 1 },
    animate: { opacity: 0.4 },
    transition: easings.exhale,
  },

  /**
   * Sheet/Drawer enter — used by ReasoningDrawer, ConceptSheet, CitationSheet.
   * 40px Y, spring landing.
   */
  gentleSlideUp: {
    initial: { opacity: 0, y: 40 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: 40 },
    transition: easings.spring,
  },

  /**
   * Camera pan + 1.5x zoom transition between Focus Walk nodes on the Map.
   */
  walkBetween: {
    transition: easings.liquid,
  },

  /**
   * Page enter: 8px Y + opacity fade over 240ms.
   * Honors prefers-reduced-motion (collapses to crossfade) via Framer Motion.
   */
  pageBreathIn: {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -8 },
    transition: easings.ease,
  },

  /**
   * Citation paragraph pulse on chip-tap (~600ms accent flash).
   * Use with `style={{ background: ... }}` on a wrapper element.
   */
  pulseHighlight: {
    animate: {
      backgroundColor: [
        'rgba(0,0,0,0)',
        'var(--accent-momentum-soft)',
        'rgba(0,0,0,0)',
      ],
    },
    transition: { duration: 0.6, ease: 'easeOut' },
  },

  /**
   * Streak counter increment — 1.1× scale spring, 200ms.
   */
  streakBeat: {
    animate: { scale: [1, 1.1, 1] },
    transition: { duration: 0.2, ease: 'easeOut' },
  },

  /**
   * Confidence slider tick — 0.92→1.04→1 per dot.
   */
  confidenceTick: {
    animate: { scale: [0.92, 1.04, 1] },
    transition: { duration: 0.18, ease: 'easeOut' },
  },
};

// ─── Looping ambient animations (use as `animate` on a motion.div) ──

/** Background-agent activity dot — slow infinite pulse. */
export const whisperInPulse: TargetAndTransition = {
  scale: [1, 1.4, 1],
  opacity: [0.6, 1, 0.6],
  transition: { duration: 1.4, repeat: Infinity, ease: 'easeInOut' },
};

/** Subtle "on a roll" tonal-line glow under the journey strip. */
export const onARollGlow: TargetAndTransition = {
  opacity: [0.4, 0.8, 0.4],
  transition: { duration: 1.6, repeat: Infinity, ease: 'easeInOut' },
};

// ─── Stagger helper ─────────────────────────────────────────────

/**
 * Use on a parent motion element to stagger child animations.
 * `staggerMs` is the gap between each child's start; `delayMs` is the
 * initial wait before any child animates.
 */
export function staggerChildren(staggerMs = 80, delayMs = 0): Transition {
  return {
    staggerChildren: staggerMs / 1000,
    delayChildren: delayMs / 1000,
  };
}

// ─── Variants for layout choreography ───────────────────────────

/** 3-beat hero reveal (Path/Today first daily visit). */
export const heroBeatVariants: Variants = {
  hidden: { opacity: 0, y: 8 },
  shown: {
    opacity: 1,
    y: 0,
    transition: easings.ease,
  },
};
