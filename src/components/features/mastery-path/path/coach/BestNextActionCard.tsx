"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Clock, Loader2, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { PathPlannerOutput } from "@/lib/agents/definitions/path-planner";

import { CoachCardShell } from "./CoachCardShell";

interface Props {
  action: PathPlannerOutput["bestNextAction"];
  courseId: string;
  /// Called by the parent to open the WhyThisSheet (P4). Optional so the card
  /// stays usable before P4 ships.
  onWhy?: () => void;
}

const KIND_LABEL = {
  session: "Study session",
  mission: "Mission",
  review: "Quick review",
} as const;

/**
 * Top-of-rail card. Mirrors the existing FocusTodayCard but is sized for the
 * 320px rail and exposes a "Why this?" affordance that opens the evidence
 * sheet (Phase 4). Owns the "Start" navigation flow.
 */
export function BestNextActionCard({ action, courseId, onWhy }: Props) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleStart() {
    setStarting(true);
    setError(null);
    try {
      const res = await fetch("/api/mastery-path/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId,
          topicName: action.title,
          missionId: action.missionId ?? undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.sessionId) {
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      router.push(`/student/courses/${courseId}/mastery-path/session/${data.sessionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStarting(false);
    }
  }

  return (
    <CoachCardShell
      eyebrow={KIND_LABEL[action.kind]}
      icon={<Sparkles className="h-3 w-3" />}
      tone="primary"
      className="bg-gradient-to-br from-amber-500/12 via-amber-500/5 to-card/80 ring-amber-200/25"
    >
      <h3 className="text-base font-semibold leading-tight text-foreground">
        {action.title}
      </h3>
      <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
        <Clock className="h-3 w-3" />
        {action.estimatedMinutes} min
      </div>
      <p className="mt-2 line-clamp-3 text-[12px] leading-snug text-muted-foreground">
        {action.why.summary}
      </p>
      <div className="mt-3 flex flex-col gap-1.5">
        <Button size="sm" onClick={handleStart} disabled={starting} className="gap-1">
          {starting ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Starting…
            </>
          ) : (
            <>
              Start now
              <ArrowRight className="h-3.5 w-3.5" />
            </>
          )}
        </Button>
        {onWhy && (
          <button
            type="button"
            onClick={onWhy}
            className="text-left text-[11px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Why this concept?
          </button>
        )}
        {error && (
          <p className="text-[11px] text-rose-500 dark:text-rose-400">{error}</p>
        )}
      </div>
    </CoachCardShell>
  );
}
