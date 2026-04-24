"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, Mail, ArrowLeft, Phone } from "lucide-react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/auth-shell";
import { ShieldIllustration } from "@/components/auth/illustrations";
import { cn } from "@/lib/utils";

type LoginError =
  | { kind: "credentials"; message: string }
  | { kind: "unverified"; email: string }
  | null;

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [tab, setTab] = useState<"email" | "phone">("email");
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
      const probe = `${result.error ?? ""} ${
        (result as { code?: string }).code ?? ""
      }`;
      if (probe.includes("EMAIL_NOT_VERIFIED")) {
        setError({ kind: "unverified", email });
      } else {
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

  function comingSoon(provider: string) {
    toast(`${provider} sign-in is coming soon`, {
      description: "For now, please sign in with your email and password.",
    });
  }

  return (
    <AuthShell
      step={1}
      heroTitle="Auth flows."
      heroSubtitle="Secure. Simple. Seamless."
      heroDescription="A unified authentication experience designed for trust, clarity, and effortless access to smarter learning."
      illustration={<ShieldIllustration />}
    >
      <Card className="border-0 shadow-none bg-transparent">
        <CardHeader className="px-0 pb-6 space-y-2 text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1 self-center text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3 w-3" />
            Back to home
          </Link>
          <CardTitle className="text-2xl font-bold tracking-tight">
            Welcome back!
          </CardTitle>
          <CardDescription className="text-base">
            Log in to continue your learning journey.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {/* Email / Phone tabs (Phone is visual-only, disabled) */}
          <div
            role="tablist"
            className="grid grid-cols-2 border-b border-border mb-6"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "email"}
              onClick={() => setTab("email")}
              className={cn(
                "pb-2 text-sm font-medium transition-colors relative",
                tab === "email"
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Email Login
              {tab === "email" && (
                <span className="absolute bottom-[-1px] left-0 right-0 h-0.5 bg-primary" />
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "phone"}
              onClick={() => {
                setTab("phone");
                toast("Phone sign-in is coming soon", {
                  description:
                    "For now, please use your email to sign in.",
                });
              }}
              className="pb-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors relative inline-flex items-center justify-center gap-1.5"
            >
              <Phone className="h-3.5 w-3.5" />
              Phone Login
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">
                soon
              </span>
            </button>
          </div>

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
                      <span className="font-medium">{error.email}</span> — check
                      your inbox (and your spam folder).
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
              <Label htmlFor="email" className="text-sm font-medium">
                Email address
              </Label>
              <Input
                id="email"
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
                className="h-11"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-sm font-medium">
                  Password
                </Label>
                <Link
                  href="/forgot-password"
                  className="text-xs text-primary font-medium hover:underline"
                >
                  Forgot?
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

            <div className="flex items-center gap-2">
              <Checkbox
                id="remember"
                checked={remember}
                onCheckedChange={(v) => setRemember(v === true)}
              />
              <Label
                htmlFor="remember"
                className="text-sm text-muted-foreground font-normal cursor-pointer"
              >
                Remember me
              </Label>
            </div>

            <Button
              type="submit"
              className="w-full h-11 brand-gradient border-0 shadow-lg shadow-teal-500/20"
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Signing in&hellip;
                </>
              ) : (
                "Log In"
              )}
            </Button>
          </form>

          {/* Divider */}
          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">
              or continue with
            </span>
            <div className="h-px flex-1 bg-border" />
          </div>

          {/* SSO placeholders — styled but trigger toast */}
          <div className="grid grid-cols-2 gap-2">
            <SsoButton provider="Google" onClick={() => comingSoon("Google")} />
            <SsoButton
              provider="Microsoft"
              onClick={() => comingSoon("Microsoft")}
            />
          </div>
          <div className="mt-2">
            <SsoButton
              provider="Apple"
              fullWidth
              onClick={() => comingSoon("Apple")}
            />
          </div>

          <div className="mt-7 text-center text-sm text-muted-foreground">
            Don&apos;t have an account?{" "}
            <Link
              href="/register"
              className="text-primary font-semibold hover:underline"
            >
              Sign up
            </Link>
          </div>

          <div className="mt-6 rounded-xl border border-border/60 bg-muted/40 px-4 py-3 flex items-start gap-2.5">
            <ShieldIcon />
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Your data is protected with enterprise-grade security and
              encryption.
            </p>
          </div>
        </CardContent>
      </Card>
    </AuthShell>
  );
}

function SsoButton({
  provider,
  onClick,
  fullWidth,
}: {
  provider: "Google" | "Microsoft" | "Apple";
  onClick: () => void;
  fullWidth?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "h-11 rounded-lg border border-border bg-background hover:bg-muted/60 transition-colors flex items-center justify-center gap-2 text-sm font-medium",
        fullWidth && "w-full",
      )}
    >
      <SsoIcon provider={provider} />
      {provider}
    </button>
  );
}

function SsoIcon({ provider }: { provider: "Google" | "Microsoft" | "Apple" }) {
  if (provider === "Google") {
    return (
      <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
        <path
          fill="#4285F4"
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.07 5.07 0 0 1-2.2 3.32v2.75h3.57c2.08-1.92 3.27-4.74 3.27-8.08z"
        />
        <path
          fill="#34A853"
          d="M12 23c2.97 0 5.46-.98 7.28-2.67l-3.57-2.75c-.99.66-2.25 1.06-3.71 1.06-2.86 0-5.28-1.93-6.14-4.52H2.18v2.84A10.99 10.99 0 0 0 12 23z"
        />
        <path
          fill="#FBBC05"
          d="M5.86 14.12a6.6 6.6 0 0 1 0-4.24V7.04H2.18a10.99 10.99 0 0 0 0 9.92l3.68-2.84z"
        />
        <path
          fill="#EA4335"
          d="M12 5.38c1.62 0 3.07.56 4.21 1.64l3.16-3.16C17.46 2.09 14.97 1 12 1A10.99 10.99 0 0 0 2.18 7.04l3.68 2.84C6.72 7.31 9.14 5.38 12 5.38z"
        />
      </svg>
    );
  }
  if (provider === "Microsoft") {
    return (
      <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
        <path fill="#F25022" d="M1 1h10v10H1z" />
        <path fill="#7FBA00" d="M13 1h10v10H13z" />
        <path fill="#00A4EF" d="M1 13h10v10H1z" />
        <path fill="#FFB900" d="M13 13h10v10H13z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden>
      <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 text-primary mt-0.5 shrink-0"
      fill="none"
      aria-hidden
    >
      <path
        d="M12 3l8 3v5c0 5-3.4 8.7-8 10-4.6-1.3-8-5-8-10V6l8-3z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M9 12l2 2 4-4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
