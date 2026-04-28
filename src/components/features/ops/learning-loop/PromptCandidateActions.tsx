"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function PromptCandidateActions({
  candidateId,
  agentId,
}: {
  candidateId: string;
  agentId: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"none" | "promote" | "reject">("none");

  async function call(action: "promote" | "reject") {
    setBusy(action);
    try {
      const res = await fetch(
        `/api/ops/learning-loop/${candidateId}/${action}`,
        { method: "POST" },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        toast.error(
          body.error ?? `${action} failed (${res.status})`,
          { duration: 4000 },
        );
        return;
      }
      toast.success(
        action === "promote"
          ? `Promoted ${agentId} candidate`
          : `Rejected ${agentId} candidate`,
        { duration: 3000 },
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
