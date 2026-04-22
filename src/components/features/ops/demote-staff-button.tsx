"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/button";

export function DemoteStaffButton({
  userId,
  email,
}: {
  userId: string;
  email: string;
}) {
  const router = useRouter();
  const [working, setWorking] = useState(false);

  async function handleDemote() {
    if (!confirm(`Demote ${email} from MasterAlp staff?`)) return;
    setWorking(true);
    try {
      const res = await fetch(`/api/ops/team/${userId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Demote failed");
      }
      const data = await res.json();
      toast.success(`Demoted ${email} to ${data.nextRole}`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Demote failed");
    } finally {
      setWorking(false);
    }
  }

  return (
    <Button
      size="sm"
      variant="outline"
      className="h-8 px-2 text-xs"
      disabled={working}
      onClick={handleDemote}
    >
      {working ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <UserMinus className="h-3 w-3" />
      )}
      <span className="ml-1">Demote</span>
    </Button>
  );
}
