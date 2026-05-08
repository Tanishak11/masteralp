"use client";

import { useState } from "react";
import { Sparkles, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

/**
 * UX Wave 3 — "Stop early" affordance for adaptive tests.
 *
 * Becomes available the moment Atlas's SE crosses below `targetSE`.
 * Posts to /api/student/adaptive-tests/[testId]/stop, which finalizes
 * the test and routes the student to the result page.
 */

type Props = {
  testId: string;
  available: boolean;
  exitHref?: string;
  className?: string;
};

export function StopEarlyButton({ testId, available, exitHref, className }: Props) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function fire() {
    setBusy(true);
    try {
      const r = await fetch(`/api/student/adaptive-tests/${testId}/stop`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!r.ok) throw new Error(await r.text());
      toast.success("Stopped early — Atlas locked in your score.");
      if (exitHref) router.push(exitHref);
      else router.refresh();
    } catch (err) {
      toast.error("Couldn't stop — try again?", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      onClick={fire}
      disabled={!available || busy}
      size="sm"
      className={cn(
        "rounded-pill text-[12px] font-semibold gap-1.5 brand-gradient text-white border-0 shadow-depth-1",
        !available && "opacity-50 grayscale",
        className,
      )}
      title={
        available
          ? "Atlas is confident — finish the test now"
          : "Available once Atlas crosses its target confidence"
      }
    >
      {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
      Stop early
    </Button>
  );
}
