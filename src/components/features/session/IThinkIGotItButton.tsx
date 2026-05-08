"use client";

import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/**
 * UX Wave 2 — "I think I got it" affordance.
 *
 * Lets a confident student request an early phase advance. The Director
 * gates with a sanity check (a quick mastery probe) before promoting
 * the session forward, so the button is fire-and-confirm rather than
 * fire-and-skip.
 */

type Props = {
  sessionId: string;
  /** Disable when the current phase doesn't allow early advance. */
  disabled?: boolean;
  /** Optional onAdvance callback the parent uses to refresh phase state. */
  onAdvance?: () => void;
  className?: string;
};

export function IThinkIGotItButton({ sessionId, disabled, onAdvance, className }: Props) {
  const [busy, setBusy] = useState(false);
  async function fire() {
    setBusy(true);
    try {
      const r = await fetch(`/api/student/sessions/${sessionId}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "i-think-i-got-it" }),
      });
      if (!r.ok) {
        const text = await r.text();
        if (r.status === 409) {
          toast.message("Atlas wants one more check", {
            description: "Try the next prompt — you're nearly there.",
          });
        } else {
          throw new Error(text);
        }
      } else {
        toast.success("Skipping ahead — nice work.");
        onAdvance?.();
      }
    } catch (err) {
      toast.error("Couldn't advance — try again?", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={busy || disabled}
      onClick={fire}
      className={cn(
        "rounded-pill text-[12px] font-semibold gap-1.5 border-progress/40 text-progress-deep hover:bg-progress-soft",
        className,
      )}
    >
      {busy ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <CheckCircle2 className="h-3 w-3" />
      )}
      I think I got it
    </Button>
  );
}
