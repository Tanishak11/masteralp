"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function RetrievalWeightsActions({
  rowId,
  version,
}: {
  rowId: string;
  version: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"none" | "promote" | "reject">("none");

  async function call(action: "promote" | "reject") {
    setBusy(action);
    try {
      const res = await fetch(
        `/api/ops/learning-loop/retrieval-weights/${rowId}/${action}`,
        { method: "POST" },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        toast.error(body.error ?? `${action} failed (${res.status})`);
        return;
      }
      toast.success(
        action === "promote"
          ? `Promoted retrieval weights v${version}`
          : `Rejected retrieval weights v${version}`,
      );
      router.refresh();
    } catch (err) {
      toast.error(`Network error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy("none");
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Button
        size="sm"
        variant="default"
        disabled={busy !== "none"}
        onClick={() => call("promote")}
      >
        <Check className="h-3.5 w-3.5 mr-1" />
        {busy === "promote" ? "Promoting…" : "Promote"}
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={busy !== "none"}
        onClick={() => call("reject")}
      >
        <X className="h-3.5 w-3.5 mr-1" />
        {busy === "reject" ? "Rejecting…" : "Reject"}
      </Button>
    </div>
  );
}
