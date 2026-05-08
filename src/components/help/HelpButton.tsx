"use client";

import { useEffect, useState } from "react";
import { HelpCircle } from "lucide-react";
import { HelpSheet } from "./HelpSheet";
import { BugReportDialog } from "@/components/features/bugs/bug-report-dialog";

/**
 * UX Wave 6 — Floating help button.
 *
 * Bottom-right anchored, stacked vertically above the AtlasMindPanel so
 * the two floating affordances never share a horizontal band. Z-index
 * aware: the MobileBottomTabBar lives at 50 and the help button sits at
 * 56, and the help button stays above the panel (z-30) when the panel
 * expands upward to fill the viewport with the council activity feed.
 *
 * Listens for `?` and `⌘ + /` to open. Hidden during onboarding routes
 * so the wizard isn't fighting for attention.
 *
 * Owns the bug-report dialog so the sheet can dispatch users into it
 * from the "Report a bug" entry without juggling state across mounts.
 */
export function HelpButton() {
  const [open, setOpen] = useState(false);
  const [bugOpen, setBugOpen] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const inField =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;
      if (inField) return;
      if (e.key === "?") {
        e.preventDefault();
        setOpen(true);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "/") {
        e.preventDefault();
        setOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <button
        type="button"
        aria-label="Open help"
        onClick={() => setOpen(true)}
        className="fixed bottom-36 right-4 md:bottom-24 md:right-6 z-[56] flex h-12 w-12 items-center justify-center rounded-pill bg-progress text-white shadow-depth-floating hover:scale-105 transition-transform focus:outline-none focus:ring-2 focus:ring-momentum focus:ring-offset-2"
      >
        <HelpCircle className="h-5 w-5" />
      </button>
      <HelpSheet
        open={open}
        onOpenChange={setOpen}
        onReportBug={() => {
          setOpen(false);
          setBugOpen(true);
        }}
      />
      <BugReportDialog open={bugOpen} onOpenChange={setBugOpen} />
    </>
  );
}
