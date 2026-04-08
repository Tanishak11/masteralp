"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AlertTriangle, RefreshCcw } from "lucide-react";
import { useErrorReport } from "@/lib/use-error-report";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useErrorReport(error, "/admin");

  return (
    <Card className="border-destructive/30 mt-8">
      <CardContent className="flex flex-col items-center justify-center py-12">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-destructive/10">
          <AlertTriangle className="h-6 w-6 text-destructive" />
        </div>
        <h3 className="mb-1 text-lg font-medium">Something went wrong</h3>
        <p className="max-w-md text-center text-sm text-muted-foreground mb-4">
          {error.message || "An error occurred loading this page."}
        </p>
        <Button variant="outline" onClick={reset}>
          <RefreshCcw className="mr-2 h-4 w-4" />
          Try again
        </Button>
      </CardContent>
    </Card>
  );
}
