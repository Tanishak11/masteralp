"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { RefreshCw, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDistanceToNow } from "date-fns";

/**
 * Phase 13 — Class Brain header. Shows last-refreshed timestamp +
 * student N + a "Refresh now" button (rate-limited 1×/hour server
 * side; the UI surfaces the 429 message from the route).
 */
export function CohortHeader({
  courseId,
  capturedAt,
  studentN,
  generatorVersion,
}: {
  courseId: string;
  capturedAt: string | null;
  studentN: number | null;
  generatorVersion: string | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function handleRefresh() {
    setError(null);
    const res = await fetch(
      `/api/professor/courses/${courseId}/cohort/refresh`,
      { method: "POST" },
    );
    if (res.ok) {
      startTransition(() => router.refresh());
    } else {
      const text = await res.text().catch(() => "");
      if (res.status === 429) {
        setError("Already refreshed within the last hour. Try again later.");
      } else {
        setError(text || `Refresh failed (HTTP ${res.status})`);
      }
    }
  }

  return (
    <div className="flex items-end justify-between gap-3">
      <div>
        <h2 className="text-base font-semibold">Class Brain</h2>
        <p className="text-xs text-muted-foreground">
          {capturedAt
            ? `Cohort of ${studentN ?? 0} · last refreshed ${formatDistanceToNow(new Date(capturedAt), { addSuffix: true })}`
            : "Generating the first snapshot — click Refresh to start."}
        </p>
        {generatorVersion && generatorVersion !== "v1" && (
          <p className="text-[10px] text-muted-foreground font-mono">
            generator {generatorVersion}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2">
        {error && <span className="text-xs text-rose-600 dark:text-rose-400">{error}</span>}
        <Button
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          disabled={isPending}
          className="gap-1.5"
        >
          {isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          Refresh now
        </Button>
      </div>
    </div>
  );
}
