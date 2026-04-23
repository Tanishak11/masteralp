"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, Trash2, Loader2, AlertTriangle, Flame } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface Props {
  user: {
    id: string;
    name: string | null;
    email: string;
    role: string;
  };
  /// Disabled when the row is the admin viewing the page, or another admin.
  /// Passing `disabledReason` surfaces the tooltip instead of rendering no-op.
  disabledReason?: string;
  /// Role of the admin *performing* the action. Purge escalation is only shown
  /// to MASTERALP_STAFF — UNIVERSITY_ADMIN stays on archive + permanent.
  callerRole?: string;
}

type Mode = "choose" | "archive" | "permanent" | "purge";

export function DeleteUserDialog({ user, disabledReason, callerRole }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("choose");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [confirmWord, setConfirmWord] = useState("");
  const [working, setWorking] = useState(false);
  const [blockers, setBlockers] = useState<Record<string, number> | null>(null);

  function reset() {
    setMode("choose");
    setConfirmEmail("");
    setConfirmWord("");
    setBlockers(null);
    setWorking(false);
  }

  async function runDelete(targetMode: "archive" | "permanent" | "purge") {
    setWorking(true);
    // Don't clear blockers on purge — we want to keep showing the counts
    // we're about to nuke, so the admin sees exactly what they confirmed.
    if (targetMode !== "purge") setBlockers(null);
    try {
      const res = await fetch(
        `/api/admin/users/${user.id}?mode=${targetMode}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        let message = "Delete failed";
        let parsedBlockers: Record<string, number> | null = null;
        try {
          const data = await res.json();
          message = data.error || data.message || message;
          if (data.blockers && typeof data.blockers === "object") {
            parsedBlockers = data.blockers as Record<string, number>;
          }
        } catch {
          // ignore
        }
        if (parsedBlockers) setBlockers(parsedBlockers);
        throw new Error(message);
      }
      toast.success(
        targetMode === "archive"
          ? "User archived"
          : targetMode === "permanent"
            ? "User permanently deleted"
            : "User and all related data purged"
      );
      setOpen(false);
      reset();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setWorking(false);
    }
  }

  const confirmMatches = confirmEmail.trim() === user.email;
  const purgeConfirmMatches =
    confirmMatches && confirmWord.trim().toUpperCase() === "PURGE";
  const canOfferPurge = callerRole === "MASTERALP_STAFF";

  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        className="h-8 px-2 text-destructive hover:text-destructive hover:bg-destructive/10"
        disabled={!!disabledReason}
        onClick={() => {
          reset();
          setOpen(true);
        }}
        title={disabledReason}
      >
        <Trash2 className="h-3.5 w-3.5" />
        <span className="sr-only">Delete user</span>
      </Button>

      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (working) return;
          setOpen(v);
          if (!v) reset();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {mode === "purge"
                ? "Purge user and all related data"
                : mode === "permanent"
                  ? "Permanently delete user"
                  : "Delete user"}
            </DialogTitle>
            <DialogDescription>
              {user.name ? `${user.name} · ` : ""}
              {user.email}
            </DialogDescription>
          </DialogHeader>

          {mode === "choose" && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setMode("archive")}
                className={cn(
                  "w-full rounded-lg border p-3 text-left transition-colors hover:bg-muted/40"
                )}
              >
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 rounded-md bg-muted p-2">
                    <Archive className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">Archive</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Blocks sign-in and hides the user from lists. All their
                      data (courses, submissions, grades) stays intact.
                      Reversible.
                    </p>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMode("permanent")}
                className={cn(
                  "w-full rounded-lg border border-destructive/30 p-3 text-left transition-colors hover:bg-destructive/5"
                )}
              >
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 rounded-md bg-destructive/10 p-2 text-destructive">
                    <Trash2 className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-destructive">
                      Permanently delete
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Removes the user row entirely. Irreversible. If they have
                      courses, submissions, or other data, this will fail and
                      you&apos;ll be asked to archive instead.
                    </p>
                  </div>
                </div>
              </button>
            </div>
          )}

          {mode === "archive" && (
            <div className="space-y-3">
              <div className="rounded-md bg-muted/40 p-3 text-sm">
                This user will no longer be able to sign in. Their records stay
                in the database and can be restored by clearing the archived
                flag.
              </div>
            </div>
          )}

          {mode === "permanent" && (
            <div className="space-y-3">
              <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                <div>
                  <p className="font-medium text-destructive">
                    This cannot be undone.
                  </p>
                  <p className="text-muted-foreground mt-0.5">
                    Type the user&apos;s email to confirm.
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirm-email" className="text-xs">
                  Type <span className="font-mono">{user.email}</span>
                </Label>
                <Input
                  id="confirm-email"
                  value={confirmEmail}
                  onChange={(e) => setConfirmEmail(e.target.value)}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder={user.email}
                />
              </div>

              {blockers && Object.keys(blockers).length > 0 && (
                <div className="rounded-md border border-warning/40 bg-warning/5 p-3 text-xs">
                  <p className="font-medium mb-1">Can&apos;t delete — related data:</p>
                  <ul className="space-y-0.5 text-muted-foreground">
                    {Object.entries(blockers).map(([label, count]) => (
                      <li key={label}>
                        <span className="font-mono">{label}</span>: {count}
                      </li>
                    ))}
                  </ul>
                  {canOfferPurge ? (
                    <div className="mt-3 border-t border-warning/40 pt-3 space-y-2">
                      <p className="text-muted-foreground">
                        Force through by purging the user AND all their
                        related data (courses they teach, every enrollment,
                        every attempt, etc.). Cannot be undone.
                      </p>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="w-full bg-red-700 hover:bg-red-800"
                        onClick={() => {
                          setMode("purge");
                          setConfirmEmail("");
                          setConfirmWord("");
                        }}
                      >
                        <Flame className="mr-1.5 h-3.5 w-3.5" />
                        Force-purge everything instead
                      </Button>
                    </div>
                  ) : (
                    <p className="mt-2">Archive instead, or remove that data first.</p>
                  )}
                </div>
              )}
            </div>
          )}

          {mode === "purge" && (
            <div className="space-y-3">
              <div className="flex items-start gap-2 rounded-md border border-red-500/40 bg-red-500/10 p-3 text-sm dark:bg-red-500/5">
                <Flame className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <div>
                  <p className="font-semibold text-red-700 dark:text-red-400">
                    Nuclear option. Everything below gets wiped.
                  </p>
                  <p className="text-muted-foreground mt-0.5">
                    The user, every course they teach, every enrollment,
                    every student attempt, every mastery record — all of
                    it, gone. This is for removing users we should never
                    have let in.
                  </p>
                </div>
              </div>

              {blockers && Object.keys(blockers).length > 0 && (
                <div className="rounded-md border border-red-500/30 bg-red-500/5 p-3 text-xs">
                  <p className="font-medium mb-1 text-red-700 dark:text-red-400">
                    Will destroy:
                  </p>
                  <ul className="space-y-0.5 text-muted-foreground">
                    {Object.entries(blockers).map(([label, count]) => (
                      <li key={label}>
                        <span className="font-mono">{label}</span>: {count}
                      </li>
                    ))}
                    <li>
                      <span className="font-mono">user</span>: 1
                    </li>
                  </ul>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="confirm-email-purge" className="text-xs">
                  Type <span className="font-mono">{user.email}</span>
                </Label>
                <Input
                  id="confirm-email-purge"
                  value={confirmEmail}
                  onChange={(e) => setConfirmEmail(e.target.value)}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder={user.email}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirm-word-purge" className="text-xs">
                  Then type <span className="font-mono">PURGE</span> to
                  unlock the button
                </Label>
                <Input
                  id="confirm-word-purge"
                  value={confirmWord}
                  onChange={(e) => setConfirmWord(e.target.value)}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="PURGE"
                />
              </div>
            </div>
          )}

          <DialogFooter>
            {mode === "choose" ? (
              <Button
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={working}
              >
                Cancel
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    // From purge, step back to permanent (where blockers are
                    // still visible). From permanent/archive, back to choose.
                    if (mode === "purge") {
                      setMode("permanent");
                      setConfirmWord("");
                    } else {
                      setMode("choose");
                    }
                  }}
                  disabled={working}
                >
                  Back
                </Button>
                {mode === "archive" ? (
                  <Button
                    variant="default"
                    onClick={() => runDelete("archive")}
                    disabled={working}
                  >
                    {working ? (
                      <>
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        Archiving…
                      </>
                    ) : (
                      <>
                        <Archive className="mr-1.5 h-3.5 w-3.5" />
                        Archive user
                      </>
                    )}
                  </Button>
                ) : mode === "permanent" ? (
                  <Button
                    variant="destructive"
                    onClick={() => runDelete("permanent")}
                    disabled={working || !confirmMatches}
                  >
                    {working ? (
                      <>
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        Deleting…
                      </>
                    ) : (
                      <>
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                        Permanently delete
                      </>
                    )}
                  </Button>
                ) : (
                  <Button
                    variant="destructive"
                    className="bg-red-700 hover:bg-red-800"
                    onClick={() => runDelete("purge")}
                    disabled={working || !purgeConfirmMatches}
                  >
                    {working ? (
                      <>
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        Purging…
                      </>
                    ) : (
                      <>
                        <Flame className="mr-1.5 h-3.5 w-3.5" />
                        Purge everything
                      </>
                    )}
                  </Button>
                )}
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
