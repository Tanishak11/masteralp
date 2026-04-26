"use client";

import { Pencil, Star, Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface Props {
  /// Triggered when the user clicks the pencil — the parent flips the row into
  /// inline-edit mode.
  onCorrect: () => void;
  /// Returns true if the boost succeeded server-side. Parent uses the result
  /// to update the displayed confidence.
  onBoost: () => Promise<boolean>;
  /// Confirmed via dialog before calling. Parent runs the soft-delete +
  /// optimistic remove.
  onForget: () => Promise<boolean>;
  /// Disables every button while another mutation is in flight.
  busy: boolean;
}

/**
 * Three-action toolbar shown on every memory row: Correct (inline edit),
 * Use more (boost confidence to 0.95 so the planner reads it earlier), and
 * Forget (soft-delete behind a confirm dialog).
 *
 * The dialog is local — there's no need for the parent to know about confirm
 * state. Hoisting it would make `MemoryPanel.tsx` busier with no benefit.
 */
export function MemoryActionButtons({ onCorrect, onBoost, onForget, busy }: Props) {
  const [forgetOpen, setForgetOpen] = useState(false);
  const [boosting, setBoosting] = useState(false);
  const [forgetting, setForgetting] = useState(false);

  async function handleBoost() {
    if (busy || boosting) return;
    setBoosting(true);
    try {
      await onBoost();
    } finally {
      setBoosting(false);
    }
  }

  async function handleConfirmForget() {
    if (forgetting) return;
    setForgetting(true);
    try {
      const ok = await onForget();
      if (ok) setForgetOpen(false);
    } finally {
      setForgetting(false);
    }
  }

  return (
    <>
      <div className="flex shrink-0 gap-1">
        <Button
          size="icon"
          variant="ghost"
          onClick={onCorrect}
          disabled={busy}
          className="h-7 w-7"
          aria-label="Correct this memory"
          title="Correct"
        >
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          onClick={handleBoost}
          disabled={busy || boosting}
          className="h-7 w-7 text-amber-600 hover:text-amber-700"
          aria-label="Use this memory more often"
          title="Use more"
        >
          <Star className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          onClick={() => setForgetOpen(true)}
          disabled={busy}
          className="h-7 w-7 text-rose-600 hover:text-rose-700"
          aria-label="Forget this memory"
          title="Forget"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>

      <Dialog open={forgetOpen} onOpenChange={setForgetOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Forget this memory?</DialogTitle>
            <DialogDescription>
              Atlas will stop considering this fact when it plans your next
              session. This takes effect on your next path regeneration.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => setForgetOpen(false)}
              disabled={forgetting}
            >
              Cancel
            </Button>
            <Button
              variant="default"
              onClick={handleConfirmForget}
              disabled={forgetting}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              {forgetting ? "Forgetting…" : "Forget"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
