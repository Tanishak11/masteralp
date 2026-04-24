"use client";

import { useMemo, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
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
import {
  Loader2,
  CheckCircle2,
  Check,
  Eye,
  EyeOff,
  ArrowLeft,
} from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { KeyIllustration } from "@/components/auth/illustrations";
import { cn } from "@/lib/utils";

type PasswordChecks = {
  length: boolean;
  upper: boolean;
  number: boolean;
};

function evaluatePassword(pw: string): PasswordChecks {
  return {
    length: pw.length >= 8,
    upper: /[A-Z]/.test(pw),
    number: /[0-9\W]/.test(pw),
  };
}

function strengthScore(c: PasswordChecks) {
  return (c.length ? 1 : 0) + (c.upper ? 1 : 0) + (c.number ? 1 : 0);
}

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const checks = useMemo(() => evaluatePassword(password), [password]);
  const strength = strengthScore(checks);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (password !== confirm) {
      setError("Passwords do not match");
      return;
    }

    setLoading(true);

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to reset password");
        setLoading(false);
        return;
      }

      setDone(true);
    } catch {
      setError("Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <div className="text-center space-y-4">
        <p className="text-sm text-muted-foreground">
          Invalid reset link. Please request a new password reset.
        </p>
        <Button asChild className="brand-gradient border-0">
          <Link href="/forgot-password">Request new link</Link>
        </Button>
      </div>
    );
  }

  if (done) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-center">
          <div className="h-14 w-14 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
            <CheckCircle2 className="h-7 w-7 text-green-600" />
          </div>
        </div>
        <div className="text-center">
          <p className="text-base font-semibold">Password reset successfully</p>
          <p className="text-sm text-muted-foreground mt-1">
            You can now sign in with your new password.
          </p>
        </div>
        <Button
          className="w-full h-11 brand-gradient border-0 shadow-lg shadow-teal-500/20"
          asChild
        >
          <Link href="/login">Sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="bg-destructive/10 text-destructive text-sm rounded-xl px-4 py-3 font-medium">
          {error}
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="password" className="text-sm font-medium">
          New password
        </Label>
        <div className="relative">
          <Input
            id="password"
            type={showPassword ? "text" : "password"}
            placeholder="Create a new password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            autoFocus
            className="h-11 pr-10"
          />
          <button
            type="button"
            aria-label={showPassword ? "Hide password" : "Show password"}
            onClick={() => setShowPassword((s) => !s)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        </div>
        {password && (
          <>
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Password strength</span>
              <span
                className={cn(
                  "font-medium",
                  strength <= 1 && "text-destructive",
                  strength === 2 && "text-amber-600 dark:text-amber-400",
                  strength === 3 && "text-green-600 dark:text-green-400",
                )}
              >
                {strength <= 1
                  ? "Weak"
                  : strength === 2
                    ? "Medium"
                    : "Strong"}
              </span>
            </div>
            <div className="flex gap-1">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className={cn(
                    "h-1 flex-1 rounded-full transition-colors",
                    strength > i
                      ? strength <= 1
                        ? "bg-destructive"
                        : strength === 2
                          ? "bg-amber-500"
                          : "bg-green-500"
                      : "bg-muted",
                  )}
                />
              ))}
            </div>
          </>
        )}
        <div className="grid grid-cols-1 gap-1 mt-1 text-[11px]">
          <Rule ok={checks.length}>At least 8 characters</Rule>
          <Rule ok={checks.upper}>One uppercase letter</Rule>
          <Rule ok={checks.number}>One number or symbol</Rule>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="confirm" className="text-sm font-medium">
          Confirm password
        </Label>
        <div className="relative">
          <Input
            id="confirm"
            type={showConfirm ? "text" : "password"}
            placeholder="Confirm your new password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
            minLength={8}
            className="h-11 pr-10"
          />
          <button
            type="button"
            aria-label={showConfirm ? "Hide password" : "Show password"}
            onClick={() => setShowConfirm((s) => !s)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            {showConfirm ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      <Button
        type="submit"
        className="w-full h-11 brand-gradient border-0 shadow-lg shadow-teal-500/20"
        disabled={loading}
      >
        {loading ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Resetting&hellip;
          </>
        ) : (
          "Reset Password"
        )}
      </Button>

      <div className="text-center">
        <Link
          href="/login"
          className="text-sm text-primary font-medium hover:underline inline-flex items-center gap-1"
        >
          <ArrowLeft className="h-3 w-3" />
          Back to login
        </Link>
      </div>
    </form>
  );
}

function Rule({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 transition-colors",
        ok ? "text-green-600 dark:text-green-400" : "text-muted-foreground",
      )}
    >
      <Check
        className={cn("h-3 w-3 shrink-0", ok ? "opacity-100" : "opacity-40")}
      />
      <span>{children}</span>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthShell
      heroTitle="Reset your password"
      heroSubtitle="and secure your account."
      heroDescription="Choose a strong password so you can keep learning securely."
      illustration={<KeyIllustration />}
    >
      <Card className="border-0 shadow-none bg-transparent">
        <CardHeader className="px-0 pb-6 text-center space-y-2">
          <CardTitle className="text-2xl font-bold tracking-tight">
            Reset your password
          </CardTitle>
          <CardDescription className="text-base">
            Create a new password that keeps your account secure.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <Suspense
            fallback={<Loader2 className="h-6 w-6 animate-spin mx-auto" />}
          >
            <ResetPasswordForm />
          </Suspense>

          <div className="mt-6 rounded-xl border border-border/60 bg-muted/40 px-4 py-3 flex items-start gap-2.5">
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
            </svg>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Your security matters. You&apos;ll be securely logged in after
              reset.
            </p>
          </div>
        </CardContent>
      </Card>
    </AuthShell>
  );
}
