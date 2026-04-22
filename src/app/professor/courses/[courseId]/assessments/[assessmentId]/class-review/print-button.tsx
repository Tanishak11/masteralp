"use client";

import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";

export function PrintButton() {
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={() => window.print()}
      className="print-hide"
    >
      <Printer className="mr-1.5 h-3.5 w-3.5" />
      Print
    </Button>
  );
}
