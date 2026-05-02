"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { useHaptic } from "@/hooks/use-haptic";
import { logger } from "@/lib/logger";
import type { HeroAction } from "@/lib/types/path";
import type { SessionStateV3 } from "@/lib/types/session";

/**
 * StartButton — the single primary CTA on the Path hero.
 *
 * Phase 10e.6 follow-up: now spawns a sessionVersion=3 session via
 * `POST /api/mastery-path/session/v3/start`, then navigates to
 * `/session/[sessionId]` where the page route's version detector
 * renders `<SessionStageOrchestrator>`. The legacy
 * `/session?conceptId=X` listing-page route remains the fallback when
 * the v3 start fails.
 *
 * Behavior:
 * - Click / tap → POST v3/start → route to /session/[id]. Haptic on
 *   activation. Loading spinner while the POST is in flight.
 * - Pressing Space or Enter anywhere on the page also fires this
 *   (single-keystroke principle, plan §8.6).
 *
 * Client component — needs `useEffect` for the keyboard listener and
 * `useRouter` for navigation.
 */
export function StartButton({
  action,
  courseId,
}: {
  /** The chosen HeroAction from the PathViewModel — supplies the focus
   *  concept + estimated minutes + question count to the v3 backend. */
  action: HeroAction;
  courseId: string;
}) {
  const router = useRouter();
  const haptic = useHaptic();
  const [pending, setPending] = useState(false);

  const start = useCallback(async () => {
    if (pending) return;
    haptic("level-up");
    setPending(true);

    try {
      const r = await fetch("/api/mastery-path/session/v3/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId,
          action: {
            conceptId: action.conceptId,
            topicName: action.topicName,
            estimatedMinutes: action.estimatedMinutes,
            questionCount: action.questionCount,
          },
        }),
      });
      if (!r.ok) {
        const text = await r.text();
        throw new Error(`status ${r.status}: ${text.slice(0, 200)}`);
      }
      const state = (await r.json()) as SessionStateV3;
      router.push(
        `/student/courses/${courseId}/mastery-path/session/${state.sessionId}`,
      );
      // Don't clear pending — we're navigating away. If the route
      // change is delayed, the spinner stays visible (correct UX).
    } catch (err) {
      logger.error("StartButton: v3/start failed, falling back to listing page", {
        courseId,
        conceptId: action.conceptId ?? null,
        error: err instanceof Error ? err.message : String(err),
      });
      // Fallback: navigate to the legacy session listing page so the
      // student isn't stranded. The listing page can spawn a session
      // via its own server action.
      const params = new URLSearchParams();
      if (action.conceptId) params.set("conceptId", action.conceptId);
      const qs = params.toString();
      router.push(
        `/student/courses/${courseId}/mastery-path/session${qs ? `?${qs}` : ""}`,
      );
    } finally {
      setPending(false);
    }
  }, [action, courseId, haptic, pending, router]);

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
      void start();
    }
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [start]);

  return (
    <button
      type="button"
      onClick={() => void start()}
      disabled={pending}
      className="
        inline-flex items-center gap-2
        rounded-full bg-[var(--accent-momentum,#FF9600)]
        px-6 py-3 text-base font-semibold text-stone-900
        shadow-[0_2px_0_rgba(120,80,30,0.18)]
        transition-transform duration-150 ease-[var(--motion-snap)]
        hover:translate-y-[-1px] active:translate-y-[1px]
        focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2
        disabled:pointer-events-none disabled:opacity-70
      "
      aria-keyshortcuts="Space Enter"
      aria-busy={pending}
    >
      {pending ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>Starting…</span>
        </>
      ) : (
        <>
          <span aria-hidden="true">▸</span>
          <span>Start</span>
        </>
      )}
    </button>
  );
}
