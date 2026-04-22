"use client";

import { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Loader2,
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Mail,
} from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";

type Status = "idle" | "verifying" | "success" | "error";

function VerifyEmailInner() {
  const params = useSearchParams();
  const token = params.get("token");
  const prefilledEmail = params.get("email") ?? "";

  const [status, setStatus] = useState<Status>(token ? "verifying" : "idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Resend form state — pre-fill from ?email= so users coming from
  // login/register don't have to re-type.
  const [email, setEmail] = useState(prefilledEmail);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSent, setResendSent] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        if (cancelled) return;
        if (res.ok) {
          setStatus("success");
        } else {
          const body = await res.json().catch(() => ({}));
          setErrorMsg(body.error || "Verification failed");
          setStatus("error");
        }
      } catch {
        if (cancelled) return;
        setErrorMsg("Network error — please try again");
        setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleResend(e: React.FormEvent) {
    e.preventDefault();
    setResendLoading(true);
    try {
      await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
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
      step={2}
      heroTitle="One last step"
      heroSubtitle="before you log in."
      heroDescription="Confirm your email so we know it's really you — then you'll be ready to subscribe and start using MasterAlp."
    >
      <Card className="border-0 shadow-none">
        <CardHeader className="px-0 pb-6">
          <CardTitle className="text-2xl font-semibold tracking-tight">
            Verify email
          </CardTitle>
          <CardDescription>
            {status === "verifying"
              ? "Confirming your email address…"
              : status === "success"
                ? "Your email is now verified."
                : status === "error"
                  ? "We couldn't verify that link."
                  : "Check your inbox for a verification link."}
            {status === "idle" && (
              <span className="block text-xs mt-1 text-muted-foreground/80">
                Not there? It might be in your spam folder.
              </span>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {status === "verifying" && (
            <div className="flex flex-col items-center gap-3 py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Verifying&hellip;</p>
            </div>
          )}

          {status === "success" && (
            <div className="space-y-4">
              <div className="flex items-center justify-center">
                <div className="h-12 w-12 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                  <CheckCircle2 className="h-6 w-6 text-green-600" />
                </div>
              </div>
              <div className="text-center">
                <p className="text-sm font-medium">Email verified</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Sign in next to activate your subscription.
                </p>
              </div>
              <Button className="w-full h-11" asChild>
                <Link href="/login">Continue to sign in</Link>
              </Button>
            </div>
          )}

          {status === "error" && (
            <div className="space-y-4">
              <div className="flex items-center justify-center">
                <div className="h-12 w-12 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center">
                  <XCircle className="h-6 w-6 text-red-600" />
                </div>
              </div>
              <div className="text-center">
                <p className="text-sm font-medium">
                  {errorMsg ?? "Verification failed"}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Verification links expire after 24 hours. Request a fresh one
                  below.
                </p>
              </div>
            </div>
          )}

          {(status === "idle" || status === "error") &&
            (resendSent ? (
              <div className="space-y-4 mt-6">
                <div className="flex items-center justify-center">
                  <div className="h-12 w-12 rounded-full bg-teal-100 dark:bg-teal-900/30 flex items-center justify-center">
                    <Mail className="h-6 w-6 text-teal-700" />
                  </div>
                </div>
                <div className="text-center">
                  <p className="text-sm font-medium">Check your email</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    If <span className="font-medium">{email}</span> is
                    registered and unverified, a new link is on its way.
                  </p>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 dark:border-amber-900/40 dark:bg-amber-950/30">
                  <p className="text-xs text-amber-900 dark:text-amber-200">
                    <span className="font-medium">Don&rsquo;t see it?</span>{" "}
                    Check your spam folder — first-time emails from new
                    senders sometimes land there.
                  </p>
                </div>
                <Button variant="outline" className="w-full" asChild>
                  <Link href="/login">
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Back to sign in
                  </Link>
                </Button>
              </div>
            ) : (
              <form onSubmit={handleResend} className="space-y-4 mt-6">
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="you@university.edu"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                    className="h-11"
                  />
                </div>
                <Button
                  type="submit"
                  className="w-full h-11"
                  disabled={resendLoading}
                >
                  {resendLoading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Sending&hellip;
                    </>
                  ) : (
                    "Resend verification link"
                  )}
                </Button>
                <div className="text-center">
                  <Link
                    href="/login"
                    className="text-sm text-muted-foreground hover:text-primary transition-colors"
                  >
                    <ArrowLeft className="inline mr-1 h-3 w-3" />
                    Back to sign in
                  </Link>
                </div>
              </form>
            ))}
        </CardContent>
      </Card>
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailInner />
    </Suspense>
  );
}
