"use client";

import { useState } from "react";
import { ShieldCheck, ShieldAlert, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { VerifierIssueSheet, type VerifierIssue } from "./VerifierIssueSheet";

/**
 * UX Wave 3 — calm "Atlas double-checked this" badge.
 *
 * Phase 26 verifier runs invisibly today. This badge surfaces its
 * verdict on any council output that's been verified. Three states:
 *
 *   pass         — small green shield, "Verified"
 *   warning      — amber shield, opens sheet on click
 *   needs-review — red badge, opens sheet on click; copy hints that a
 *                  human will look at it
 *
 * Every variant is keyboard-accessible + screen-reader friendly.
 */

export type VerifierStatus = "pass" | "warning" | "needs-review";

type Props = {
  status: VerifierStatus;
  /** Issues surfaced by the verifier — drive the sheet contents. */
  issues?: VerifierIssue[];
  /** Optional inline label override. */
  label?: string;
  /** Optional class for wrapping <span>. */
  className?: string;
  /** Compact pill (no label, icon only). */
  compact?: boolean;
};

const META: Record<
  VerifierStatus,
  { label: string; icon: typeof ShieldCheck; tint: string }
> = {
  "pass": {
    label: "Verified",
    icon: ShieldCheck,
    tint: "bg-progress-soft text-progress-deep border-progress/30",
  },
  "warning": {
    label: "Caveat",
    icon: ShieldAlert,
    tint: "bg-momentum-soft text-momentum-deep border-momentum/30",
  },
  "needs-review": {
    label: "Pending review",
    icon: AlertTriangle,
    tint: "bg-destructive/10 text-destructive border-destructive/30",
  },
};

export function VerifierBadge({ status, issues = [], label, className, compact }: Props) {
  const [open, setOpen] = useState(false);
  const meta = META[status];
  const interactive = status !== "pass" || issues.length > 0;
  const Tag = interactive ? "button" : "span";
  const text = label ?? meta.label;
  return (
    <>
      <Tag
        type={interactive ? "button" : undefined}
        onClick={interactive ? () => setOpen(true) : undefined}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-pill border px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest",
          meta.tint,
          interactive && "hover:shadow-depth-1 transition-shadow ease-snap",
          className,
        )}
        title={interactive ? "Atlas verified — click for details" : "Atlas verified"}
        aria-label={`Atlas verifier: ${text}`}
      >
        <meta.icon className="h-3 w-3" strokeWidth={2.4} />
        {!compact && <span>{text}</span>}
        {!compact && issues.length > 0 && (
          <span className="font-mono opacity-70">·{issues.length}</span>
        )}
      </Tag>
      {interactive && (
        <VerifierIssueSheet
          open={open}
          onOpenChange={setOpen}
          status={status}
          issues={issues}
        />
      )}
    </>
  );
}
