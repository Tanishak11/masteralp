"use client";

import { CheckCircle2, X, Lightbulb } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { WhisperCardPublic } from "@/lib/types/lecture";

/**
 * Phase 14 — the single whisper-card slot on the prof's podium.
 *
 * Renders the most recent unactioned card (or null when there isn't
 * one). Accept / Dismiss buttons fire the corresponding API. Auto-fade
 * after 60s is handled by the parent client component (manages a
 * setTimeout to mark the card dismissed).
 */
export function WhisperCardSlot({
  card,
  onAccept,
  onDismiss,
}: {
  card: WhisperCardPublic | null;
  onAccept: (cardId: string) => void;
  onDismiss: (cardId: string) => void;
}) {
  if (!card) {
    return (
      <div className="rounded-2xl border border-dashed border-border/60 bg-muted/10 p-6 min-h-[120px] flex items-center justify-center">
        <p className="text-xs text-muted-foreground italic">
          No whisper. Atlas is reading the room.
        </p>
      </div>
    );
  }
  return (
    <div
      className={cn(
        "rounded-2xl border p-5 space-y-3",
        card.kind === "engagement"
          ? "border-emerald-500/30 bg-emerald-50/30 dark:bg-emerald-950/10"
          : "border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/10",
      )}
    >
      <div className="flex items-start gap-2">
        <Lightbulb className="h-4 w-4 mt-0.5 text-amber-500 shrink-0" />
        <p className="text-sm font-semibold leading-snug flex-1">{card.headline}</p>
      </div>
      <p className="text-sm text-foreground/80 leading-relaxed pl-6">{card.body}</p>
      <div className="flex justify-end gap-2 pt-1">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onDismiss(card.id)}
          className="h-7 px-3 text-xs"
        >
          <X className="h-3 w-3 mr-1" /> Dismiss
        </Button>
        <Button
          size="sm"
          onClick={() => onAccept(card.id)}
          className="h-7 px-3 text-xs"
        >
          <CheckCircle2 className="h-3 w-3 mr-1" /> Used it
        </Button>
      </div>
    </div>
  );
}
