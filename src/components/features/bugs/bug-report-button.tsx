"use client";

import { useState, useSyncExternalStore } from "react";
import { useSession } from "next-auth/react";
import { Bug } from "lucide-react";

import { cn } from "@/lib/utils";
import { BugReportDialog } from "./bug-report-dialog";

// 2026-05 audit: replaced the `useEffect(() => setMounted(true), [])`
// hydration trick with useSyncExternalStore so React-19's
// set-state-in-effect lint stays clean. The store has no subscription
// surface — we just need a different value on server vs. client to
// gate render of a fixed-position floating button.
const subscribeMounted = () => () => {};
const getMounted = () => true;
const getMountedServer = () => false;

export function BugReportButton({ className }: { className?: string }) {
  const { status } = useSession();
  const mounted = useSyncExternalStore(
    subscribeMounted,
    getMounted,
    getMountedServer,
  );

  const [open, setOpen] = useState(false);

  if (!mounted) return null;
  if (status !== "authenticated") return null;

  return (
    <>
      <button
        type="button"
        aria-label="Report a bug"
        onClick={() => setOpen(true)}
        className={cn(
          "fixed bottom-4 right-4 z-50 inline-flex items-center gap-2 rounded-full border border-border bg-background/95 px-4 py-2 text-xs font-medium shadow-md backdrop-blur-sm transition-colors hover:bg-accent hover:text-accent-foreground",
          className,
        )}
      >
        <Bug className="h-3.5 w-3.5" />
        Report a bug
      </button>
      <BugReportDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
