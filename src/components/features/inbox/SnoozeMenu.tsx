"use client";

import { useState } from "react";
import { CalendarClock, Clock, Coffee, Check, X, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";

/**
 * UX Wave 2 — snooze menu for an inbox card.
 *
 * Three quick targets (tomorrow morning / after my next session / Thursday)
 * + dismiss + "I did it" (acted). Each click POSTs to
 * /api/student/inbox/snooze and refreshes the page so the card updates.
 */

type Action = "tomorrow_morning" | "after_session" | "thursday" | "dismiss" | "acted";

const LABELS: Record<Action, { label: string; icon: typeof Clock }> = {
  tomorrow_morning: { label: "Tomorrow morning",     icon: Coffee },
  after_session:    { label: "After my next session", icon: Clock },
  thursday:         { label: "Thursday at 9am",       icon: CalendarClock },
  acted:            { label: "I did this",            icon: Check },
  dismiss:          { label: "Dismiss",               icon: X },
};

export function SnoozeMenu({ nudgeId }: { nudgeId: string }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function fire(action: Action) {
    setBusy(true);
    try {
      const r = await fetch("/api/student/inbox/snooze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nudgeId, action }),
      });
      if (!r.ok) throw new Error(await r.text());
      toast.success(toastFor(action));
      router.refresh();
    } catch (err) {
      toast.error("Couldn't update — try again?", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-card px-3 py-1.5 text-[12px] font-semibold text-ink hover:bg-muted/40 disabled:opacity-60 transition-colors"
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Clock className="h-3 w-3" />}
        Snooze
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52 rounded-card">
        <DropdownMenuLabel className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
          Remind me later
        </DropdownMenuLabel>
        {(["tomorrow_morning", "after_session", "thursday"] as Action[]).map((a) => {
          const { label, icon: Icon } = LABELS[a];
          return (
            <DropdownMenuItem key={a} onClick={() => fire(a)} className="gap-2">
              <Icon className="h-3.5 w-3.5 text-ink-muted" />
              {label}
            </DropdownMenuItem>
          );
        })}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => fire("acted")} className="gap-2 text-progress-deep">
          <Check className="h-3.5 w-3.5" />
          {LABELS.acted.label}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => fire("dismiss")}
          className="gap-2 text-destructive focus:text-destructive"
        >
          <X className="h-3.5 w-3.5" />
          {LABELS.dismiss.label}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function toastFor(a: Action): string {
  switch (a) {
    case "tomorrow_morning": return "Snoozed until tomorrow at 8am.";
    case "after_session":    return "We'll bring this back after your next session.";
    case "thursday":         return "Snoozed to Thursday at 9am.";
    case "dismiss":          return "Dismissed.";
    case "acted":            return "Nice work — marked done.";
  }
}
