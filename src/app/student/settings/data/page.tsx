"use client";

import { useState } from "react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Download, Trash2, Loader2, Map } from "lucide-react";
import { toast } from "sonner";

/**
 * UX Wave 6 — Data section.
 *
 * Three blocks:
 *  1. Where my data lives (static us-east-1 tile until Phase 21 adds
 *     DataResidencyRegion).
 *  2. Download everything (existing /api/student/export endpoint).
 *  3. Delete account with 7-day cooling-off (DELETE confirmation
 *     phrase + email-confirm follow-up flow).
 */
export default function DataSettings() {
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle className="font-medium flex items-center gap-2">
            <Map className="h-4 w-4" /> Where your data lives
          </CardTitle>
          <CardDescription>
            Atlas data is stored in a single primary region. Backups are
            encrypted and retained for 30 days.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-pebble border border-border bg-surface-canvas px-4 py-3 inline-flex items-center gap-3">
            <span className="h-2.5 w-2.5 rounded-full bg-progress" />
            <div>
              <p className="text-sm font-semibold text-ink-strong">
                AWS US-East-1
              </p>
              <p className="text-xs text-ink-muted">Northern Virginia · Primary</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium flex items-center gap-2">
            <Download className="h-4 w-4" /> Download everything
          </CardTitle>
          <CardDescription>
            A JSON file with your profile, enrollments, sessions, mastery
            state, and tutor history. Generated on demand.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              window.location.href = "/api/student/export";
            }}
          >
            <Download className="mr-1.5 h-4 w-4" /> Export
          </Button>
        </CardContent>
      </Card>

      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle className="font-medium text-destructive flex items-center gap-2">
            <Trash2 className="h-4 w-4" /> Delete account
          </CardTitle>
          <CardDescription>
            Seven-day cooling-off, then permanent. We email you to confirm
            before anything is removed; you can cancel during the window.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="destructive" size="sm" onClick={() => setShowDeleteDialog(true)}>
            Begin deletion
          </Button>
        </CardContent>
      </Card>

      <AlertDialog
        open={showDeleteDialog}
        onOpenChange={(open: boolean) => {
          setShowDeleteDialog(open);
          if (!open) setDeleteConfirm("");
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Begin account deletion?</AlertDialogTitle>
            <AlertDialogDescription>
              We&apos;ll email you to confirm. After 7 days without cancellation
              your profile, enrollments, sessions, mastery, and tutor history
              are permanently removed. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="py-2">
            <Label htmlFor="delete-confirm" className="text-sm">
              Type <span className="font-mono font-semibold">DELETE</span> to confirm
            </Label>
            <Input
              id="delete-confirm"
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              placeholder="DELETE"
              className="mt-2"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={deleteConfirm !== "DELETE" || deleting}
              onClick={async () => {
                setDeleting(true);
                try {
                  const res = await fetch("/api/user/delete-account", { method: "DELETE" });
                  if (res.ok) {
                    toast.success("Cooling-off begun. Check your email.");
                    setShowDeleteDialog(false);
                  } else {
                    const data = await res.json();
                    toast.error(data.error || "Failed");
                  }
                } catch {
                  toast.error("Failed");
                } finally {
                  setDeleting(false);
                }
              }}
            >
              {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Begin deletion
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
