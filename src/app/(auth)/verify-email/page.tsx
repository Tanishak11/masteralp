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
  MousePointerClick,
  Clock,
  Inbox,
} from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { EnvelopeIllustration } from "@/components/auth/illustrations";

type Status = "idle" | "verifying" | "success" | "error";

function VerifyEmailInner() {
  const params = useSearchParams();
  const token = params.get("token");
  const prefilledEmail = params.get("email") ?? "";

  const [status, setStatus] = useState<Status>(token ? "verifying" : "idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
      illustration={<EnvelopeIllustration />}
    >
      <Card className="border-0 shadow-none bg-transparent">
        <CardHeader className="px-0 pb-6 text-center space-y-2">
          <CardTitle className="text-2xl font-bold tracking-tight">
            Verify your email
          </CardTitle>
          <CardDescription className="text-base">
            {status === "verifying" &&
              "Confirming your email address…"}
            {status === "success" && "Your email is now verified."}
            {status === "error" && "We couldn't verify that link."}
            {status === "idle" && (
              <>
                We&apos;ve sent a verification link to{" "}
                <span className="font-medium text-foreground">
                  {prefilledEmail || "your email"}
                </span>
              </>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {status === "verifying" && (
            <div className="flex flex-col items-center gap-3 py-8">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">Verifying&hellip;</p>
            </div>
          )}

          {status === "success" && (
            <div className="space-y-4">
              <div className="flex items-center justify-center">
                <div className="h-14 w-14 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                  <CheckCircle2 className="h-7 w-7 text-green-600" />
                </div>
              </div>
              <div className="text-center">
                <p className="text-base font-semibold">Email verified</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Sign in next to activate your subscription.
                </p>
              </div>
              <Button
                className="w-full h-11 brand-gradient border-0 shadow-lg shadow-teal-500/20"
                asChild
              >
                <Link href="/login">Continue to sign in</Link>
              </Button>
            </div>
          )}

          {status === "error" && (
            <div className="space-y-4">
              <div className="flex items-center justify-center">
                <div className="h-14 w-14 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center">
                  <XCircle className="h-7 w-7 text-red-600" />
                </div>
              </div>
              <div className="text-center">
                <p className="text-base font-semibold">
                  {errorMsg ?? "Verification failed"}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Verification links expire after 24 hours. Request a fresh one
                  below.
                </p>
              </div>
            </div>
          )}

          {(status === "idle" || status === "error") && (
            <>
              <div className="rounded-xl border border-border/60 bg-muted/30 p-4 space-y-3 mb-5">
                <InfoRow icon={MousePointerClick}>
                  Click the link in the email to verify your account.
                </InfoRow>
                <InfoRow icon={Clock}>
                  It may take a few minutes to arrive in your inbox.
                </InfoRow>
                <InfoRow icon={Inbox}>
                  Don&apos;t forget to check your spam or promotions folder.
                </InfoRow>
              </div>

              {resendSent ? (
                <div className="text-center space-y-4">
                  <p className="text-sm">
                    Sent — if{" "}
                    <span className="font-medium">{email}</span> is registered,
                    a new link is on its way.
                  </p>
                  <Button variant="outline" className="w-full" asChild>
                    <Link href="/login">
                      <ArrowLeft className="mr-2 h-4 w-4" />
                      Back to sign in
                    </Link>
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleResend} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="email" className="text-sm font-medium">
                      Email address
                    </Label>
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
                    className="w-full h-11 brand-gradient border-0 shadow-lg shadow-teal-500/20"
                    disabled={resendLoading}
                  >
                    {resendLoading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Sending&hellip;
                      </>
                    ) : (
                      "Resend verification email"
                    )}
                  </Button>
                  <div className="text-center text-sm">
                    <Link
                      href="/login"
                      className="text-muted-foreground hover:text-primary inline-flex items-center gap-1"
                    >
                      <ArrowLeft className="h-3 w-3" />
                      Back to login
                    </Link>
                  </div>
                </form>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </AuthShell>
  );
}

function InfoRow({
  icon: Icon,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5 text-sm text-muted-foreground">
      <div className="h-6 w-6 rounded-full bg-background border border-border/60 flex items-center justify-center shrink-0 mt-0.5">
        <Icon className="h-3 w-3 text-primary" />
      </div>
      <p className="leading-relaxed">{children}</p>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailInner />
    </Suspense>
  );
}
