"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, RefreshCw } from "lucide-react";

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
 * renders `<SessionStageOrchestrator>`.
 *
 * On failure: surfaces an inline retry chip with the server's typed
 * error message. Previously the button silently fell back to the
 * legacy `/session?conceptId=X` listing page, which left the student
 * thinking nothing had happened (and obscured real backend errors).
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const start = useCallback(async () => {
    if (pending) return;
    haptic("level-up");
    setPending(true);
    setErrorMessage(null);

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
        let code = "UNKNOWN";
        let message = `Couldn't start your session (${r.status}).`;
        try {
          const body = (await r.json()) as {
            error?: { code?: string; message?: string };
          };
          if (body?.error?.code) code = body.error.code;
          if (body?.error?.message) message = body.error.message;
        } catch {
          // body wasn't JSON — keep the fallback message
        }
        throw Object.assign(new Error(message), { code });
      }
      const state = (await r.json()) as SessionStateV3;
      router.push(
        `/student/courses/${courseId}/mastery-path/session/${state.sessionId}`,
      );
      // Don't clear pending — we're navigating away. If the route
      // change is delayed, the spinner stays visible (correct UX).
    } catch (err) {
      logger.error("StartButton: v3/start failed", {
        courseId,
        conceptId: action.conceptId ?? null,
        error: err instanceof Error ? err.message : String(err),
      });
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Couldn't start your session. Try again.",
      );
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
    <div className="flex flex-col items-stretch gap-2">
      <button
        type="button"
        onClick={() => void start()}
        disabled={pending}
        className="
          inline-flex items-center justify-center gap-2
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
        ) : errorMessage ? (
          <>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Try again</span>
          </>
        ) : (
          <>
            <span aria-hidden="true">▸</span>
            <span>Start</span>
          </>
        )}
      </button>
      {errorMessage && (
        <p
          role="alert"
          className="flex items-center justify-center gap-1.5 text-xs text-red-600 dark:text-red-400"
        >
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{errorMessage}</span>
        </p>
      )}
    </div>
  );
}
