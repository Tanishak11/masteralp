"use client";

import { Sparkles } from "lucide-react";
import { createPortal } from "react-dom";

import { useIsClient } from "@/lib/hooks/use-is-client";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { JourneyViewModel } from "@/lib/services/path-view-model";

import { CoachRail } from "./CoachRail";

interface Props {
  vm: JourneyViewModel;
  courseId: string;
  onWhy?: () => void;
}

/**
 * Mobile (<lg) presentation of the coach rail. A floating "AI Coach" button
 * pinned to the bottom-right opens a Sheet from the bottom edge containing
 * the same CoachRail used on desktop.
 *
 * Rendered via portal because an ancestor in the page tree has a CSS
 * `transform`, which would otherwise re-anchor `position: fixed` to that
 * ancestor's box instead of the viewport.
 *
 * Hidden at lg+ where the rail is already inline alongside the journey.
 */
export function CoachRailMobileSheet({ vm, courseId, onWhy }: Props) {
  const isClient = useIsClient();
  if (!isClient) return null;

  return createPortal(
    <div className="fixed bottom-20 right-4 z-40 lg:hidden">
      <Sheet>
        <SheetTrigger
          render={
            <Button
              size="lg"
              className="gap-2 rounded-full shadow-lg ring-1 ring-foreground/10"
            />
          }
        >
          <Sparkles className="h-4 w-4" />
          AI Coach
        </SheetTrigger>
        <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto">
          <SheetHeader>
            <SheetTitle>AI Coach</SheetTitle>
            <SheetDescription>
              Atlas&apos;s reasoning behind today&apos;s path.
            </SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-4">
            <CoachRail vm={vm} courseId={courseId} onWhy={onWhy} />
          </div>
        </SheetContent>
      </Sheet>
    </div>,
    document.body,
  );
}
