"use client";

import { useState } from "react";
import { signIn, signOut, getSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles, ShieldAlert } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

/**
 * Dedicated login for MasterAlp internal staff. Completely separate from
 * the customer-facing /login — different URL, different visual identity,
 * and strictly gated by role. Non-staff credentials are rejected here
 * (they'd sign in fine at /login, but not here).
 */
export default function OpsLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const result = await signIn("credentials", {
      email,
      password,
      redirect: false,
    });

    if (result?.error) {
      setError("Invalid email or password.");
      setLoading(false);
      return;
    }

    // Success at the credential layer — now enforce role. Anyone with a
    // valid customer account could authenticate here, but /ops is staff-only,
    // so we sign them back out if the session isn't MASTERALP_STAFF.
    const session = await getSession();
    if (session?.user?.role !== "MASTERALP_STAFF") {
      await signOut({ redirect: false });
      setError(
        "This login is for MasterAlp staff only. Use the main sign-in page for customer accounts."
      );
      setLoading(false);
      return;
    }

    router.push("/ops");
    router.refresh();
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-950 px-4 py-10 text-zinc-50">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-2 mb-1">
          <Sparkles className="h-5 w-5 text-amber-400" />
          <span className="text-lg font-semibold tracking-tight">MasterAlp</span>
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-amber-400 bg-amber-400/10 rounded px-1.5 py-0.5">
          Internal · /ops
        </span>
        <h1 className="text-2xl font-semibold tracking-tight mt-6">
          Staff sign-in
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Access restricted to MasterAlp team members.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4 mt-8">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="staff-email" className="text-zinc-300">
              Email
            </Label>
            <Input
              id="staff-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              required
              autoFocus
              className="bg-zinc-900 border-zinc-800 text-zinc-50 focus-visible:ring-amber-400/40"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="staff-password" className="text-zinc-300">
              Password
            </Label>
            <Input
              id="staff-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
              className="bg-zinc-900 border-zinc-800 text-zinc-50 focus-visible:ring-amber-400/40"
            />
          </div>

          <Button
            type="submit"
            disabled={loading}
            className="w-full bg-amber-500 text-zinc-950 hover:bg-amber-400"
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Signing in&hellip;
              </>
            ) : (
              "Sign in"
            )}
          </Button>
        </form>

        <p className="text-xs text-zinc-500 mt-6">
          Not a MasterAlp staff member?{" "}
          <a href="/login" className="text-zinc-300 hover:text-zinc-100 underline underline-offset-4">
            Customer sign-in →
          </a>
        </p>
      </div>
    </div>
  );
}
