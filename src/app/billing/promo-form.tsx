"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, TicketPercent, CheckCircle2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

/**
 * Pilot promo-code redemption on /billing.
 *
 * Hidden behind a "Have a promo code?" toggle by default to keep the
 * paywall surface clean for non-pilot users. On success we hard-reload
 * the page so the server re-reads `paymentStatus` and the role-aware
 * redirector sends the user to their dashboard.
 */
export function PromoForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setLoading(true);
    try {
      const res = await fetch("/api/billing/promo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ promoCode: code.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(body.error || "Could not apply promo code");
        setLoading(false);
        return;
      }
      toast.success("Promo code applied — you're all set!", {
        icon: <CheckCircle2 className="h-4 w-4" />,
      });
      // /billing redirects PAID/EXEMPT users to the role-aware dashboard
      // redirector, which then routes by role. Just refresh the server
      // component and push to /dashboard.
      router.push("/dashboard");
      router.refresh();
    } catch {
      toast.error("Something went wrong. Please try again.");
      setLoading(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full inline-flex items-center justify-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors py-2"
      >
        <TicketPercent className="h-3.5 w-3.5" />
        Have a promo code?
      </button>
    );
  }

  return (
    <div className="rounded-xl border border-border/60 bg-muted/30 p-4 space-y-3">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <TicketPercent className="h-4 w-4 text-primary" />
        Redeem a promo code
      </div>
      <form onSubmit={handleSubmit} className="flex gap-2">
        <Input
          placeholder="Enter your code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          maxLength={40}
          className="h-10 font-mono uppercase"
          autoFocus
          disabled={loading}
        />
        <Button type="submit" disabled={loading || !code.trim()} className="h-10">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Apply"}
        </Button>
      </form>
      <p className="text-[11px] text-muted-foreground leading-relaxed">
        If your code is recognized, billing is skipped entirely and
        you&apos;ll be taken to your dashboard.
      </p>
    </div>
  );
}
