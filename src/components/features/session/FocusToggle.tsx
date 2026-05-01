"use client";

import { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/**
 * UX Wave 2 — Focus mode toggle.
 *
 * Hides nav + chrome + dims everything but the current question card.
 * Optional Pomodoro chime + countdown is gated behind a setting (W6).
 *
 * Implementation: toggling sets a `focus-mode` class on `<html>` so any
 * surface-cls=hide-in-focus element fades away. Honors prefers-reduced-
 * motion (no fade, just instant hide).
 */

type Props = {
  /** Optional initial state. Default false. */
  initialOn?: boolean;
};

export function FocusToggle({ initialOn = false }: Props) {
  const [on, setOn] = useState(initialOn);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.classList.toggle("focus-mode", on);
  }, [on]);

  useEffect(() => {
    return () => {
      if (typeof document !== "undefined") {
        document.documentElement.classList.remove("focus-mode");
      }
    };
  }, []);

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => setOn((v) => !v)}
      className={cn(
        "rounded-pill text-[12px] font-semibold gap-1.5 border-border",
        on && "bg-ink-strong text-background border-ink-strong hover:bg-ink hover:text-background",
      )}
      aria-pressed={on}
      title={on ? "Exit focus mode" : "Enter focus mode (hides chrome)"}
    >
      {on ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      {on ? "Exit focus" : "Focus"}
    </Button>
  );
}
