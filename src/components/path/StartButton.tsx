"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { useHaptic } from "@/hooks/use-haptic";

/**
 * StartButton — the single primary CTA on the Path hero.
 *
 * Behavior (plan §3 + §8.6 single-keystroke principle):
 * - Click or tap → spawn a session (currently routes to the existing
 *   `/session` entry; the new `start-session` POST endpoint that
 *   creates a `StudySession` with mood metadata lands in P8).
 * - Pressing **Space** or **Enter** anywhere on the page also fires this.
 * - Haptic on activation.
 *
 * Client component — needs `useEffect` for the keyboard listener and
 * `useRouter` for navigation.
 *
 * The component is intentionally narrow — it does *not* know about
 * concept ids or session shape. Next phases will pass an explicit
 * `onStart` callback that posts the session-start payload.
 */
export function StartButton({
  conceptId,
  courseId,
}: {
  conceptId?: string | null;
  courseId: string;
}) {
  const router = useRouter();
  const haptic = useHaptic();

  function start() {
    haptic("level-up");
    // Until P8 ships the session-start endpoint we route to the existing
    // session listing entry; that page handles "start a new session for
    // this concept" via its own server action.
    const params = new URLSearchParams();
    if (conceptId) params.set("conceptId", conceptId);
    const qs = params.toString();
    router.push(
      `/student/courses/${courseId}/mastery-path/session${qs ? `?${qs}` : ""}`,
    );
  }

  // Single-keystroke: Space or Enter starts the session, but only when
  // the document focus is on the body (not in an input / textarea / chat).
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if (e.key !== " " && e.key !== "Enter") return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (target.isContentEditable) return;
      // Defer: don't preempt buttons that have their own handlers — only
      // fire when no interactive element is focused.
      if (target !== document.body) return;
      e.preventDefault();
      start();
    }
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conceptId, courseId]);

  return (
    <button
      type="button"
      onClick={start}
      className="
        inline-flex items-center gap-2
        rounded-full bg-[var(--accent-momentum,#FF9600)]
        px-6 py-3 text-base font-semibold text-stone-900
        shadow-[0_2px_0_rgba(120,80,30,0.18)]
        transition-transform duration-150 ease-[var(--motion-snap)]
        hover:translate-y-[-1px] active:translate-y-[1px]
        focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2
      "
      aria-keyshortcuts="Space Enter"
    >
      <span aria-hidden="true">▸</span>
      <span>Start</span>
    </button>
  );
}
