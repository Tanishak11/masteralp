"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface Props {
  universalConceptId: string;
  universalConceptName: string;
  /** Disabled-state hint surfaced as the tooltip. */
  ineligibleReason?: string;
}

/**
 * Phase 16 — "Claim credential" CTA shown on /student/credentials and
 * (in pulse-ring form) on the SkillConstellation. POSTs to the issue
 * API, then refreshes the route to show the new credential.
 */
export function ClaimCredentialButton({
  universalConceptId,
  universalConceptName,
  ineligibleReason,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function claim() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/student/credentials/issue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ universalConceptId }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (ineligibleReason) {
    return (
      <button
        type="button"
        disabled
        title={ineligibleReason}
        className="px-3 py-1.5 text-xs font-medium rounded-md bg-muted text-muted-foreground cursor-not-allowed"
      >
        Not yet eligible
      </button>
    );
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={claim}
        disabled={busy}
        className="px-3 py-1.5 text-xs font-semibold rounded-md bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity"
      >
        {busy ? "Issuing…" : `Claim "${universalConceptName}" credential`}
      </button>
      {error ? (
        <p className="text-[11px] text-destructive">{error}</p>
      ) : null}
    </div>
  );
}
