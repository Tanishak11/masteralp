"use client";

import { Button } from "@/components/ui/button";
import { Play, Square, Send } from "lucide-react";

/**
 * Phase 14 — controls bar. Shows the right action based on state:
 *   - Idle:  "Start lecture"
 *   - Live:  "Fire pulse" + "End"
 */
export function StartEndBar({
  state,
  onStart,
  onEnd,
  onFirePulse,
}: {
  state: "idle" | "live" | "ending";
  onStart: () => void;
  onEnd: () => void;
  onFirePulse: () => void;
}) {
  if (state === "idle") {
    return (
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={onStart} className="gap-1.5">
          <Play className="h-3.5 w-3.5" />
          Start lecture
        </Button>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={onFirePulse}
        disabled={state === "ending"}
        className="gap-1.5"
      >
        <Send className="h-3.5 w-3.5" />
        Fire pulse
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={onEnd}
        disabled={state === "ending"}
        className="gap-1.5 text-rose-600 dark:text-rose-400"
      >
        <Square className="h-3.5 w-3.5" />
        End
      </Button>
    </div>
  );
}
