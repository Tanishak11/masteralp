"use client";

import { Hash } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";

import { useIsClient } from "@/lib/hooks/use-is-client";

import { AgentTraceSheet } from "./AgentTraceSheet";
import { useTraceShortcut } from "./useTraceShortcut";

type StaffRole =
  | "UNIVERSITY_ADMIN"
  | "PROFESSOR"
  | "TEACHING_ASSISTANT"
  | "MASTERALP_STAFF";

interface Props {
  /// The currently signed-in user's role. The pill renders only for staff;
  /// students see nothing and the keyboard shortcut is a no-op.
  role: string;
  courseId: string;
}

const STAFF: ReadonlySet<StaffRole> = new Set([
  "UNIVERSITY_ADMIN",
  "PROFESSOR",
  "TEACHING_ASSISTANT",
  "MASTERALP_STAFF",
]);

/**
 * Tiny "Trace" pill anchored bottom-left of the page. Only rendered for staff
 * users (UNIVERSITY_ADMIN, PROFESSOR, TEACHING_ASSISTANT, MASTERALP_STAFF).
 * Acts as a discovery affordance for the Cmd/Ctrl+Shift+T keyboard shortcut
 * that opens the AgentTraceSheet.
 *
 * Portal'd to document.body for the same reason as CoachRailMobileSheet — an
 * ancestor in the layout tree has a CSS transform that re-anchors fixed
 * positioning to the wrong containing block.
 */
export function AdminTracePill({ role, courseId }: Props) {
  const [open, setOpen] = useState(false);
  const isClient = useIsClient();

  useTraceShortcut(() => {
    if (!STAFF.has(role as StaffRole)) return;
    setOpen(true);
  });

  if (!isClient) return null;
  if (!STAFF.has(role as StaffRole)) return null;

  return createPortal(
    <>
      <div className="fixed bottom-4 left-4 z-40 hidden lg:block">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full bg-foreground/10 px-3 py-1.5 text-[11px] font-medium text-foreground/80 ring-1 ring-foreground/15 backdrop-blur-sm hover:bg-foreground/15"
          title="Open agent trace (⌘⇧T)"
        >
          <Hash className="h-3 w-3" />
          Trace
          <kbd className="ml-1 rounded bg-foreground/10 px-1 py-0.5 text-[9px] font-mono text-foreground/70">
            ⌘⇧T
          </kbd>
        </button>
      </div>
      <AgentTraceSheet open={open} onOpenChange={setOpen} courseId={courseId} />
    </>,
    document.body,
  );
}
