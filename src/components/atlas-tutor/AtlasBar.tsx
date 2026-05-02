"use client";

import { useEffect, useState } from "react";

import { AtlasChat } from "./AtlasChat";

/**
 * AtlasBar — collapsed-by-default surface on Path.
 *
 * Plan §3 Part 2: A persistent bar that opens into a full Atlas chat.
 * When closed, a single line that **rotates through context-aware
 * prompts** every 4 seconds — never a static "Ask anything".
 *
 *   ●  Atlas just finished re-reading lecture 7.   Ask anything ›
 *   ●  3 students asked about chain rule today.    Ask anything ›
 *   ●  You marked product rule mastered yesterday. Ask anything ›
 *
 * For P5 MVP the rotated lines are a hardcoded poster-set so the
 * affordance reads correctly. Real signal-driven prompts (LectureChunk
 * timestamps, cohort `tutor_messages` aggregates, AgentMemory updates)
 * land in P5e via `GET /api/mastery-path/atlas/contextual-prompts`.
 *
 * Tap → opens AtlasChat as a side-sheet.
 */

const PROMPTS = [
  "Atlas just finished re-reading your course materials.",
  "Ask Atlas to explain anything you're stuck on.",
  "Atlas can quiz you on what you've learned this week.",
  "Need a worked example? Atlas has them ready.",
];

export function AtlasBar({
  courseId,
  conceptId,
}: {
  courseId: string;
  /** Optional: pin chat to a specific concept (e.g., from in-session). */
  conceptId?: string | null;
}) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);

  // Rotate every 4 seconds. Pause when the document is hidden so we
  // don't churn animation frames in the background.
  useEffect(() => {
    let id: number | null = null;
    function start() {
      id = window.setInterval(
        () => setIndex((i) => (i + 1) % PROMPTS.length),
        4000,
      );
    }
    function stop() {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
    }
    function onVisibility() {
      if (document.hidden) stop();
      else start();
    }
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open Atlas chat"
        className="
          group flex w-full items-center gap-3 rounded-2xl
          border border-border bg-[var(--surface-elevated,white)]
          px-4 py-3 text-left
          transition-colors duration-150
          hover:border-foreground/20
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring
        "
      >
        {/* Status dot — animated thinking-blue ping. */}
        <span
          aria-hidden="true"
          className="
            inline-block h-1.5 w-1.5 shrink-0 animate-pulse
            rounded-full bg-[var(--accent-thinking,oklch(0.65_0.18_220))]
          "
        />
        {/* Rotating prompt — CSS-faded between rotations via key swap. */}
        <span
          key={index}
          className="flex-1 truncate text-sm text-muted-foreground animate-in fade-in duration-200"
        >
          {PROMPTS[index]}
        </span>
        <span className="text-sm text-foreground/80 transition-transform duration-150 group-hover:translate-x-0.5">
          Ask anything ›
        </span>
      </button>

      <AtlasChat
        open={open}
        onOpenChange={setOpen}
        courseId={courseId}
        conceptId={conceptId ?? null}
      />
    </>
  );
}
