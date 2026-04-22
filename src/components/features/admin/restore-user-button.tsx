"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  userId: string;
  email: string;
}

export function RestoreUserButton({ userId, email }: Props) {
  const router = useRouter();
  const [working, setWorking] = useState(false);

  async function handleRestore() {
    setWorking(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore" }),
      });
      if (!res.ok) {
        let msg = "Restore failed";
        try {
          const data = await res.json();
          msg = data.error || msg;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
      toast.success(`Restored ${email}`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Restore failed");
    } finally {
      setWorking(false);
    }
  }

  return (
    <Button
      size="sm"
      variant="outline"
      className="h-8 px-2 text-xs"
      onClick={handleRestore}
      disabled={working}
    >
      {working ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <RotateCcw className="h-3 w-3" />
      )}
      <span className="ml-1">Restore</span>
    </Button>
  );
}
