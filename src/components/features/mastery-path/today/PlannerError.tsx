"use client";

import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PlannerError({ courseName }: { courseName: string }) {
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 dark:border-amber-900 dark:bg-amber-950/40">
      <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200">
        <AlertCircle className="h-4 w-4" />
        <span className="text-sm font-medium">Atlas is thinking</span>
      </div>
      <p className="mt-2 text-sm text-amber-900/80 dark:text-amber-100/80">
        Couldn&apos;t put together your plan for {courseName} just now. This is usually
        transient — try again.
      </p>
      <Button
        size="sm"
        variant="outline"
        className="mt-4 gap-2"
        onClick={() => window.location.reload()}
      >
        <RefreshCw className="h-3.5 w-3.5" />
        Retry
      </Button>
    </div>
  );
}
