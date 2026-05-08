"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface Props {
  initialHandle: string | null;
}

/**
 * Phase 16 — handle editor. Set/update the public portfolio slug.
 * Lives on /student/settings. Validates client-side; server enforces
 * uniqueness + format.
 */
export function HandleEditor({ initialHandle }: Props) {
  const [handle, setHandle] = useState(initialHandle ?? "");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function save() {
    setBusy(true);
    setError(null);
    setSuccess(false);
    try {
      const res = await fetch("/api/student/profile/handle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ handle: handle.trim().toLowerCase() }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      setSuccess(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div>
        <p className="text-sm font-semibold">Public portfolio handle</p>
        <p className="text-xs text-muted-foreground mt-1">
          Your credentials are visible at{" "}
          <code className="text-foreground">
            /u/{handle.trim().toLowerCase() || "your-handle"}
          </code>{" "}
          — share this URL with employers. 3–30 chars: lowercase letters,
          numbers, hyphens.
        </p>
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          value={handle}
          onChange={(e) => setHandle(e.target.value)}
          maxLength={30}
          placeholder="karan-vazirani"
          className="flex-1 px-3 py-2 text-sm border border-border rounded-md bg-background"
        />
        <button
          type="button"
          onClick={save}
          disabled={busy || !handle.trim()}
          className="px-4 py-2 text-xs font-semibold rounded-md bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      ) : null}
      {success ? (
        <p className="text-[11px] text-emerald-600">Saved.</p>
      ) : null}
    </div>
  );
}
