"use client";

import { ArrowLeft, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PhaseProgress } from "./phase-progress";
import type { SessionProgress } from "@/lib/types/session";
import { useEffect, useState } from "react";

interface SessionTopBarProps {
  topicName: string;
  progress: SessionProgress;
  startedAt?: number;
  onExit: () => void;
}

export function SessionTopBar({ topicName, progress, startedAt, onExit }: SessionTopBarProps) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!startedAt) return;
    const interval = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [startedAt]);

  const mins = Math.floor(elapsed / 60);
  const secs = elapsed % 60;

  return (
    <div className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-border/40 bg-background/95 px-4 backdrop-blur-sm sm:px-6">
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={onExit}
          className="gap-1.5 text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden sm:inline">Save & Exit</span>
        </Button>
        <div className="h-4 w-px bg-border" />
        <span className="text-sm font-medium truncate max-w-[200px] sm:max-w-none">
          {topicName}
        </span>
      </div>

      <PhaseProgress phaseProgress={progress.phaseProgress} />

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Clock className="h-3.5 w-3.5" />
        <span className="tabular-nums">
          {mins}:{secs.toString().padStart(2, "0")}
        </span>
      </div>
    </div>
  );
}
