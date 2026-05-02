"use client";

import { useRouter } from "next/navigation";

import { useHaptic } from "@/hooks/use-haptic";
import type { HeroAction } from "@/lib/types/path";

/**
 * AlternativeActionRow — a discarded Tactician candidate.
 *
 * Plan §7.5.1: "The student can tap an alternative in the drawer to
 * swap. Their override gets logged to PhaseDecisionOutcome for offline
 * RL." For P4 the swap is **navigation only** (routes to a session
 * scoped to the alternative's concept) — the persistence layer that
 * logs the override lands in P2e.
 *
 * Visual treatment: secondary to the chosen action — hairline border,
 * smaller type, muted accent. Tap → navigate.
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

  function swap() {
    haptic("tap");
    const params = new URLSearchParams();
    if (action.conceptId) params.set("conceptId", action.conceptId);
    const qs = params.toString();
    router.push(
      `/student/courses/${courseId}/mastery-path/session${qs ? `?${qs}` : ""}`,
    );
  }

  return (
    <button
      type="button"
      onClick={swap}
      className="
        group flex w-full flex-col gap-1.5 rounded-lg
        border border-border/70 px-4 py-3 text-left
        transition-colors duration-150
        hover:border-foreground/20 hover:bg-muted/40
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
      "
      aria-label={`Swap to: ${action.actionText}`}
    >
      <p className="text-sm font-medium leading-snug text-foreground">
        {action.actionText}
      </p>
      <p className="text-xs text-muted-foreground">
        {action.estimatedMinutes} min · {action.questionCount} questions
        <span className="ml-2 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
          swap to this ›
        </span>
      </p>
    </button>
  );
}
