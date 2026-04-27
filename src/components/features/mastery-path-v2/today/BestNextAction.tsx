"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  action: {
    kind: "session" | "mission" | "review";
    title: string;
    why: string;
    topicId: string | null;
    conceptId: string | null;
    missionId: string | null;
    estimatedMinutes: number;
  };
}

const KIND_LABEL = {
  session: "Study session",
  mission: "Mission",
  review: "Quick review",
} as const;

export function BestNextAction({ action }: Props) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleStart() {
    setStarting(true);
    setError(null);
    try {
      const res = await fetch("/api/mastery-path-v2/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          topicName: action.title,
          missionId: action.missionId ?? undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.sessionId) {
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      router.push(`/student/mastery-path-v2/session/${data.sessionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStarting(false);
    }
  }

  return (
    <div className="rounded-2xl border bg-card p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          {KIND_LABEL[action.kind]}
        </span>
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <Clock className="h-3 w-3" />
          {action.estimatedMinutes} min
        </div>
      </div>
      <h2 className="mt-3 text-xl font-semibold">{action.title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{action.why}</p>
      <div className="mt-5">
        <Button size="lg" onClick={handleStart} disabled={starting} className="gap-2">
          {starting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Starting…
            </>
          ) : (
            <>
              Start
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Button>
        {error && (
          <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{error}</p>
        )}
      </div>
    </div>
  );
}
