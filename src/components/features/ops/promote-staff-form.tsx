"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, UserPlus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function PromoteStaffForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [working, setWorking] = useState(false);

  async function handlePromote(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) return;
    setWorking(true);
    try {
      // 1) Look up the user by email via a small resolver fetch.
      const lookup = await fetch(
        `/api/ops/team/resolve?email=${encodeURIComponent(trimmed)}`,
        { cache: "no-store" }
      );
      if (!lookup.ok) {
        const data = await lookup.json().catch(() => ({}));
        throw new Error(data.error || "User not found");
      }
      const { id } = (await lookup.json()) as { id: string };

      // 2) Promote.
      const res = await fetch(`/api/ops/team/${id}`, { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Promote failed");
      }
      toast.success(`Promoted ${trimmed} to MASTERALP_STAFF`);
      setEmail("");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Promote failed");
    } finally {
      setWorking(false);
    }
  }

  return (
    <form onSubmit={handlePromote} className="flex items-center gap-2">
      <Input
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="teammate@masteralp.com"
        required
        disabled={working}
        className="flex-1"
      />
      <Button type="submit" disabled={working || !email.trim()}>
        {working ? (
          <>
            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            Promoting…
          </>
        ) : (
          <>
            <UserPlus className="mr-1.5 h-3.5 w-3.5" />
            Promote to staff
          </>
        )}
      </Button>
    </form>
  );
}
