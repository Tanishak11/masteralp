"use client";

import { useState } from "react";

import { trackReasoningDrawerOpened } from "@/lib/services/track-client-event";
import type { PathViewModel } from "@/lib/types/path";

import { ReasoningDrawer } from "./ReasoningDrawer";

/**
 * WhyThisButton — opens the Reasoning Drawer.
 *
 * P3 shipped a stub; P4 wires the real drawer. Tap → opens the
 * controlled ReasoningDrawer Sheet with the full intelligence-layer
 * payload (chain rows, sparkline, counterfactual, alternatives, full
 * trace toggle).
 *
 * V2.1 Q7 — fires `trackReasoningDrawerOpened` on each open transition so
 * we can measure how often students actually look at the reasoning. The
 * call is fire-and-forget and never blocks the open animation.
 */
export function WhyThisButton({
  vm,
  courseId,
}: {
  vm: PathViewModel;
  courseId: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          trackReasoningDrawerOpened({ courseId });
          setOpen(true);
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="
          group inline-flex items-center gap-1
          text-sm text-muted-foreground
          transition-colors duration-150 hover:text-foreground
          focus-visible:outline-none focus-visible:underline focus-visible:underline-offset-4
        "
      >
        Why this
        <span
          aria-hidden="true"
          className="transition-transform duration-150 group-hover:translate-x-0.5"
        >
          ›
        </span>
      </button>

      <ReasoningDrawer
        vm={vm}
        courseId={courseId}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
