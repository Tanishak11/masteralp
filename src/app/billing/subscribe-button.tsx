"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2, CreditCard, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SubscribeButton({ label = "Subscribe" }: { label?: string }) {
  const [loading, setLoading] = useState(false);
  const [redirecting, setRedirecting] = useState(false);

  async function go() {
    setLoading(true);
    try {
      const res = await fetch("/api/stripe/checkout", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.url) {
        throw new Error(body.error ?? "Could not start Checkout");
      }
      // Stripe-hosted flow — paint the "Redirecting…" card overlay BEFORE
      // the browser begins navigating, so users see a clear handoff
      // message rather than a frozen Subscribe button during the
      // cross-origin lag.
      setRedirecting(true);
      window.location.href = body.url;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Checkout failed");
      setLoading(false);
    }
  }

  return (
    <>
      <Button
        onClick={go}
        disabled={loading}
        size="lg"
        className="w-full h-11"
      >
        {loading ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <CreditCard className="mr-2 h-4 w-4" />
        )}
        {label}
      </Button>

      {redirecting ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-6"
        >
          <div className="max-w-sm w-full rounded-2xl border border-border bg-card p-8 shadow-xl text-center space-y-4">
            <div className="flex items-center justify-center">
              <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                <Loader2 className="h-6 w-6 text-primary animate-spin" />
              </div>
            </div>
            <div className="space-y-1">
              <p className="font-semibold">Redirecting to Stripe</p>
              <p className="text-sm text-muted-foreground flex items-center justify-center gap-1.5">
                <ExternalLink className="h-3.5 w-3.5" />
                Opening secure checkout…
              </p>
            </div>
            <p className="text-xs text-muted-foreground">
              You&apos;ll complete payment on Stripe&apos;s hosted page, then
              return here automatically.
            </p>
          </div>
        </div>
      ) : null}
    </>
  );
}

export function ManageSubscriptionButton() {
  const [loading, setLoading] = useState(false);

  async function go() {
    setLoading(true);
    try {
      const res = await fetch("/api/stripe/portal", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.url) {
        throw new Error(body.error ?? "Could not open the billing portal");
      }
      window.location.href = body.url;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Portal failed");
      setLoading(false);
    }
  }

  return (
    <Button variant="outline" onClick={go} disabled={loading} className="w-full">
      {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
      Manage subscription
    </Button>
  );
}
