"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";

import { useHaptic } from "@/hooks/use-haptic";
import { logger } from "@/lib/logger";
import type { HeroAction } from "@/lib/types/path";
import type { SessionStateV3 } from "@/lib/types/session";

/**
 * AlternativeActionRow — a discarded Tactician candidate.
 *
 * Plan §7.5.1: "The student can tap an alternative in the drawer to
 * swap. Their override gets logged to PhaseDecisionOutcome for offline
 * RL." For P4 the swap spawns a v3 session and routes to it (mirroring
 * the StartButton flow). The override-logging persistence layer lands
 * in P2e.
 *
 * Previously this routed to `/session?conceptId=X` which 404'd because
 * no such page exists — `/session/[sessionId]` is the actual route and
 * a session must be created via the API first.
 *
 * Visual treatment: secondary to the chosen action — hairline border,
 * smaller type, muted accent. Tap → POST v3/start → navigate.
 */
export function AlternativeActionRow({
  action,
  courseId,
}: {
  action: HeroAction;
  courseId: string;
}) {
  const router = useRouter();
  const haptic = useHaptic();
  const [pending, setPending] = useState(false);
  const [errored, setErrored] = useState(false);

  async function swap() {
    if (pending) return;
    haptic("tap");
    setPending(true);
    setErrored(false);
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
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const state = (await r.json()) as SessionStateV3;
      router.push(
        `/student/courses/${courseId}/mastery-path/session/${state.sessionId}`,
      );
    } catch (err) {
      logger.error("AlternativeActionRow: session start failed", {
        courseId,
        conceptId: action.conceptId ?? null,
        error: err instanceof Error ? err.message : String(err),
      });
      setErrored(true);
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void swap()}
      disabled={pending}
      aria-busy={pending}
      className="
        group flex w-full flex-col gap-1.5 rounded-lg
        border border-border/70 px-4 py-3 text-left
        transition-colors duration-150
        hover:border-foreground/20 hover:bg-muted/40
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
        disabled:opacity-60 disabled:hover:bg-transparent
      "
      aria-label={`Swap to: ${action.actionText}`}
    >
      <p className="text-sm font-medium leading-snug text-foreground">
        {action.actionText}
      </p>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {pending ? (
          <>
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            <span>Starting…</span>
          </>
        ) : errored ? (
          <>
            <AlertCircle className="h-3 w-3" aria-hidden="true" />
            <span>Couldn&apos;t start — tap to retry</span>
          </>
        ) : (
          <>
            <span>
              {action.estimatedMinutes} min · {action.questionCount} questions
            </span>
            <span className="ml-2 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
              swap to this ›
            </span>
          </>
        )}
      </p>
    </button>
  );
}
