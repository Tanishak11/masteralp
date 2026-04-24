"use client";

import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { Loader2, AlertTriangle } from "lucide-react";

/**
 * Force sign-out landing page.
 *
 * Purpose: break the `/login → /dashboard → /login` redirect loop that
 * happens when a user's JWT is still valid (so the middleware treats
 * them as logged in) but the DB row it points at no longer exists
 * (dev reset, admin deletion, etc.). Server-side `redirect("/login")`
 * can't clear the stale cookie, so we route to this client-side page
 * which calls NextAuth's `signOut()` — that wipes the cookie and
 * bounces to /login cleanly.
 *
 * Listed as a public page in proxy.ts so the middleware doesn't try
 * to redirect it anywhere.
 *
 * Hardening: NextAuth's `signOut()` occasionally throws a
 * `ClientFetchError: Failed to fetch` (transient dev-server blip or
 * /api/auth/session 5xx). If that happens, fall back to nuking the
 * session cookies locally + hard-navigating to /login so the user
 * isn't stranded on a spinner.
 */
export default function LogoutPage() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await signOut({ callbackUrl: "/login" });
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : "Unknown error";
        // Best-effort manual cookie cleanup — if the NextAuth endpoint
        // is unreachable we still want the session gone client-side.
        try {
          [
            "next-auth.session-token",
            "__Secure-next-auth.session-token",
            "authjs.session-token",
            "__Secure-authjs.session-token",
            "next-auth.csrf-token",
            "__Secure-next-auth.csrf-token",
          ].forEach((name) => {
            document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
          });
        } catch {
          /* ignore */
        }
        setError(message);
        // Give the user 800ms to see the "falling back" state, then
        // hard-navigate so any residual state is flushed.
        setTimeout(() => {
          window.location.href = "/login";
        }, 800);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="flex flex-col items-center gap-4 text-center max-w-sm">
        <div
          className={`flex h-12 w-12 items-center justify-center rounded-full ${
            error ? "bg-amber-500/10" : "bg-primary/10"
          }`}
        >
          {error ? (
            <AlertTriangle className="h-6 w-6 text-amber-600" />
          ) : (
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          )}
        </div>
        <div>
          <p className="text-sm font-semibold">
            {error ? "Session endpoint unreachable" : "Signing you out\u2026"}
          </p>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
            {error
              ? "Clearing your session locally and sending you to the login page\u2026"
              : "You'll be redirected to the login page in a moment."}
          </p>
        </div>
        {error && (
          <a
            href="/login"
            className="text-xs text-primary font-medium hover:underline"
          >
            Go to login now
          </a>
        )}
      </div>
    </div>
  );
}
