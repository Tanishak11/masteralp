"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, AlertTriangle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

/**
 * UX Wave 2 — irreversible "Forget everything" dialog.
 *
 * Two-step confirmation: type the literal word "FORGET" to enable the
 * destructive action. Audited via LearningEvent at the API.
 */
export function ForgetEverythingDialog() {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function fire() {
    setBusy(true);
    try {
      const r = await fetch("/api/student/memory/forget-all", { method: "POST" });
      if (!r.ok) throw new Error(await r.text());
      toast.success("Atlas's memory cleared.");
      setOpen(false);
      setConfirm("");
      router.refresh();
    } catch (err) {
      toast.error("Couldn't forget — try again?", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) setConfirm("");
      }}
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="rounded-pill text-[12px] gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/5"
      >
        <AlertTriangle className="h-3 w-3" />
        Forget everything
      </Button>
      <DialogContent className="rounded-sheet">
        <DialogHeader>
          <DialogTitle>Forget everything Atlas knows about you</DialogTitle>
          <DialogDescription className="text-ink-muted">
            This is permanent. Atlas will lose every memory it has written about
            your preferences, goals, misconceptions, and behaviors. Your
            sessions and grades stay intact — only the memory layer resets.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <p className="text-sm text-ink">
            Type <code className="font-mono font-bold text-destructive">FORGET</code> to confirm.
          </p>
          <Input
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="FORGET"
            className="rounded-tile"
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={fire}
            disabled={busy || confirm !== "FORGET"}
            className="rounded-pill bg-destructive text-white border-0 hover:bg-destructive/90 gap-2"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Yes — forget everything
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
