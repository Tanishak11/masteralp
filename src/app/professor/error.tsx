"use client";

import { Button } from "@/components/ui/button";
import { AlertTriangle, RefreshCcw, ArrowLeft } from "lucide-react";
import { useErrorReport } from "@/lib/use-error-report";
import Link from "next/link";

export default function ProfessorError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useErrorReport(error, "/professor");

  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10">
        <AlertTriangle className="h-6 w-6 text-destructive" />
      </div>
      <h3 className="text-lg font-semibold">Something went wrong</h3>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">
        {error.message || "We ran into an issue loading this page. Please try again."}
      </p>
      <div className="mt-6 flex items-center gap-3">
        <Button variant="outline" size="sm" asChild>
          <Link href="/professor/overview">
            <ArrowLeft className="mr-2 h-3.5 w-3.5" />
            Overview
          </Link>
        </Button>
        <Button size="sm" onClick={reset}>
          <RefreshCcw className="mr-2 h-3.5 w-3.5" />
          Try again
        </Button>
      </div>
    </div>
  );
}
