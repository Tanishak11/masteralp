"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Mail, ArrowLeft } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";

type LoginError =
  | { kind: "credentials"; message: string }
  | { kind: "unverified"; email: string }
  | null;

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<LoginError>(null);
  const [loading, setLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSent, setResendSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResendSent(false);

    const result = await signIn("credentials", {
      email,
      password,
      redirect: false,
    });

    if (result?.error) {
      // Specific failure mode: the credentials were valid but the email
      // hasn't been verified yet. NextAuth v5 surfaces the thrown
      // `Error("EMAIL_NOT_VERIFIED")` from authorize() in `result.code`
      // (and historical versions stuffed it into `result.error` as well),
      // so check both. Anything else is a bad credential.
      const probe = `${result.error ?? ""} ${
        (result as { code?: string }).code ?? ""
      }`;
      if (probe.includes("EMAIL_NOT_VERIFIED")) {
        setError({ kind: "unverified", email });
      } else {
        // Fallback: probe the verification API directly. NextAuth v5 sometimes
        // collapses authorize() throws into a generic "CredentialsSignin"
        // string with no code, so we need a separate signal.
        try {
          const r = await fetch("/api/auth/check-verified", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password }),
          });
          if (r.ok) {
            const { unverified } = (await r.json()) as { unverified?: boolean };
            if (unverified) {
              setError({ kind: "unverified", email });
              setLoading(false);
              return;
            }
          }
        } catch {
          // Fall through to credentials error.
        }
        setError({ kind: "credentials", message: "Invalid email or password" });
      }
      setLoading(false);
    } else {
      router.push("/dashboard");
      router.refresh();
    }
  }

  async function handleResend() {
    if (error?.kind !== "unverified") return;
    setResendLoading(true);
    try {
      await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: error.email }),
      });
      setResendSent(true);
    } catch {
      setResendSent(true);
    } finally {
      setResendLoading(false);
    }
  }

  return (
    <AuthShell
      step={1}
      heroTitle="Assessment recovery"
      heroSubtitle="that drives mastery."
      heroDescription="Diagnose learning gaps, deliver targeted remediation, and unlock meaningful score recovery — all grounded in your course structure."
    >
      <Card className="border-0 shadow-none">
        <CardHeader className="px-0 pb-6 space-y-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1 self-start text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3 w-3" />
            Back to home
          </Link>
          <div>
            <CardTitle className="text-2xl font-semibold tracking-tight">
              Welcome back
            </CardTitle>
            <CardDescription>
              Sign in to your account to continue
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="px-0">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error?.kind === "credentials" && (
              <div className="bg-destructive/10 text-destructive text-sm rounded-xl px-4 py-3 font-medium">
                {error.message}
              </div>
            )}
            {error?.kind === "unverified" && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-900/40 dark:bg-amber-950/30 space-y-3">
                <div className="flex gap-3">
                  <Mail className="h-4 w-4 mt-0.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <div className="text-sm text-amber-900 dark:text-amber-100">
                    <p className="font-medium">Verify your email to sign in</p>
                    <p className="mt-1 text-xs text-amber-800/90 dark:text-amber-200/90">
                      We sent a link to{" "}
                      <span className="font-medium">{error.email}</span> —
                      check your inbox (and your spam folder).
                    </p>
                  </div>
                </div>
                {resendSent ? (
                  <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
                    ✓ Sent — check your inbox.
                  </p>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full border-amber-300 bg-white hover:bg-amber-100 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-900/40"
                    onClick={handleResend}
                    disabled={resendLoading}
                  >
                    {resendLoading ? (
                      <>
                        <Loader2 className="mr-2 h-3 w-3 animate-spin" />
                        Sending&hellip;
                      </>
                    ) : (
                      "Resend verification email"
                    )}
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setResendSent(false);
                  }}
                  className="block w-full text-xs text-amber-700/80 hover:text-amber-900 dark:text-amber-300/80 dark:hover:text-amber-100 transition-colors"
                >
                  Already verified? Try signing in again.
                </button>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@university.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
                className="h-11"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                <Link
                  href="/forgot-password"
                  className="text-xs text-muted-foreground hover:text-primary transition-colors"
                >
                  Forgot password?
                </Link>
              </div>
              <Input
                id="password"
                type="password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="h-11"
              />
            </div>

            <Button type="submit" className="w-full h-11" disabled={loading}>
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

          <div className="mt-8 text-center text-sm text-muted-foreground">
            Don&apos;t have an account?{" "}
            <Link href="/register" className="text-primary font-medium hover:underline">
              Create one
            </Link>
          </div>
        </CardContent>
      </Card>
    </AuthShell>
  );
}
