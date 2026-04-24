"use client";

import { useMemo, useState } from "react";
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
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Loader2,
  Mail,
  ArrowLeft,
  TicketPercent,
  Check,
  Eye,
  EyeOff,
} from "lucide-react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/auth-shell";
import {
  GradCapIllustration,
  EnvelopeIllustration,
} from "@/components/auth/illustrations";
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

function passwordStrengthScore(checks: PasswordChecks) {
  return (
    (checks.length ? 1 : 0) +
    (checks.upper ? 1 : 0) +
    (checks.number ? 1 : 0)
  );
}

export default function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<"PROFESSOR" | "STUDENT">("PROFESSOR");
  const [promoCode, setPromoCode] = useState("");
  const [showPromo, setShowPromo] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSent, setResendSent] = useState(false);

  const checks = useMemo(() => evaluatePassword(password), [password]);
  const strength = passwordStrengthScore(checks);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!agreed) {
      setError("Please agree to the Terms of Service and Privacy Policy.");
      return;
    }
    setLoading(true);
    setError("");

    try {
      const body: {
        name: string;
        email: string;
        password: string;
        role: "PROFESSOR" | "STUDENT";
        promoCode?: string;
      } = { name, email, password, role };
      if (promoCode.trim()) body.promoCode = promoCode.trim();

      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Registration failed");
        setLoading(false);
        return;
      }

      setRegistered(true);
      setLoading(false);
    } catch {
      setError("Something went wrong");
      setLoading(false);
    }
  }

  async function handleResend() {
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

  function comingSoon(provider: string) {
    toast(`${provider} sign-up is coming soon`, {
      description: "For now, please create an account with your email.",
    });
  }

  if (registered) {
    return (
      <AuthShell
        step={2}
        heroTitle="Check your inbox"
        heroSubtitle="you're almost in."
        heroDescription="Click the verification link we sent you to activate your account and continue to sign in."
        illustration={<EnvelopeIllustration />}
      >
        <Card className="border-0 shadow-none bg-transparent">
          <CardHeader className="px-0 pb-6 text-center">
            <CardTitle className="text-2xl font-bold tracking-tight">
              Verify your email
            </CardTitle>
            <CardDescription className="text-base">
              We&apos;ve sent a verification link to{" "}
              <span className="font-medium text-foreground">{email}</span>
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0 space-y-4">
            <div className="rounded-xl border border-border/60 bg-muted/30 p-4 space-y-3">
              <InfoRow>Click the link in the email to verify your account.</InfoRow>
              <InfoRow>It may take a few minutes to arrive in your inbox.</InfoRow>
              <InfoRow>
                Don&apos;t forget to check your spam or promotions folder.
              </InfoRow>
            </div>

            <Button
              className="w-full h-11 brand-gradient border-0 shadow-lg shadow-teal-500/20"
              asChild
            >
              <Link href="/login">Continue to sign in</Link>
            </Button>

            <div className="text-center text-sm">
              {resendSent ? (
                <p className="text-muted-foreground">
                  Didn&apos;t receive the email?{" "}
                  <span className="font-medium text-foreground">
                    Sent — check your inbox.
                  </span>
                </p>
              ) : (
                <>
                  <span className="text-muted-foreground">
                    Didn&apos;t receive the email?{" "}
                  </span>
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={resendLoading}
                    className="text-primary font-medium hover:underline disabled:opacity-50"
                  >
                    {resendLoading ? "Resending…" : "Resend verification email"}
                  </button>
                </>
              )}
            </div>

            <div className="text-center">
              <Link
                href="/register"
                onClick={() => {
                  setRegistered(false);
                  setResendSent(false);
                }}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors inline-flex items-center gap-1"
              >
                <ArrowLeft className="h-3 w-3" />
                Wrong email? Start over
              </Link>
            </div>
          </CardContent>
        </Card>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      step={1}
      heroTitle="Every student deserves"
      heroSubtitle="a path to mastery."
      heroDescription="Create your account to start building courses, assessments, and personalized learning pathways."
      illustration={<GradCapIllustration />}
    >
      <Card className="border-0 shadow-none bg-transparent">
        <CardHeader className="px-0 pb-5 text-center space-y-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1 self-center text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3 w-3" />
            Back to home
          </Link>
          <CardTitle className="text-2xl font-bold tracking-tight">
            Create your account
          </CardTitle>
          <CardDescription className="text-base">
            Join MasterAlp and unlock your learning potential.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="bg-destructive/10 text-destructive text-sm rounded-lg px-4 py-3">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <Label className="text-sm font-medium">I am a…</Label>
              <RadioGroup
                value={role}
                onValueChange={(val) =>
                  setRole(val as "PROFESSOR" | "STUDENT")
                }
                className="grid grid-cols-2 gap-3"
              >
                <Label
                  htmlFor="role-professor"
                  className={cn(
                    "flex items-center justify-center rounded-xl border-2 px-4 py-3 cursor-pointer transition-colors",
                    role === "PROFESSOR"
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-border/80",
                  )}
                >
                  <RadioGroupItem
                    value="PROFESSOR"
                    id="role-professor"
                    className="sr-only"
                  />
                  <span className="font-medium text-sm">Professor</span>
                </Label>
                <Label
                  htmlFor="role-student"
                  className={cn(
                    "flex items-center justify-center rounded-xl border-2 px-4 py-3 cursor-pointer transition-colors",
                    role === "STUDENT"
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-border/80",
                  )}
                >
                  <RadioGroupItem
                    value="STUDENT"
                    id="role-student"
                    className="sr-only"
                  />
                  <span className="font-medium text-sm">Student</span>
                </Label>
              </RadioGroup>
            </div>

            <div className="space-y-2">
              <Label htmlFor="name" className="text-sm font-medium">
                Full name
              </Label>
              <Input
                id="name"
                placeholder="Enter your full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="h-11"
              />
            </div>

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
                className="h-11"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password" className="text-sm font-medium">
                Password
              </Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Create a password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  className="h-11 pr-10"
                />
                <button
                  type="button"
                  aria-label={
                    showPassword ? "Hide password" : "Show password"
                  }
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
                  <div className="flex items-center justify-between text-xs mt-1">
                    <span className="text-muted-foreground">
                      Password strength
                    </span>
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
              <div className="grid grid-cols-1 gap-1 mt-2 text-[11px]">
                <Rule ok={checks.length}>At least 8 characters</Rule>
                <Rule ok={checks.upper}>One uppercase letter</Rule>
                <Rule ok={checks.number}>One number or symbol</Rule>
              </div>
            </div>

            {/* Promo code */}
            {showPromo ? (
              <div className="space-y-2">
                <Label htmlFor="promo" className="text-sm font-medium">
                  Promo code
                </Label>
                <Input
                  id="promo"
                  placeholder="Enter your code"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  maxLength={40}
                  className="h-11 font-mono uppercase"
                  autoFocus
                />
                <p className="text-xs text-muted-foreground">
                  If your code is recognized, billing is skipped.
                </p>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowPromo(true)}
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                <TicketPercent className="h-3.5 w-3.5" />
                Have a promo code?
              </button>
            )}

            <div className="flex items-start gap-2 pt-1">
              <Checkbox
                id="agree"
                checked={agreed}
                onCheckedChange={(v) => setAgreed(v === true)}
                className="mt-0.5"
              />
              <Label
                htmlFor="agree"
                className="text-xs text-muted-foreground font-normal cursor-pointer leading-snug"
              >
                I agree to the{" "}
                <Link
                  href="/security"
                  className="text-primary font-medium hover:underline"
                >
                  Terms of Service
                </Link>{" "}
                and{" "}
                <Link
                  href="/security"
                  className="text-primary font-medium hover:underline"
                >
                  Privacy Policy
                </Link>
              </Label>
            </div>

            <Button
              type="submit"
              className="w-full h-11 brand-gradient border-0 shadow-lg shadow-teal-500/20"
              disabled={loading || !agreed}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Creating account&hellip;
                </>
              ) : (
                "Create Account"
              )}
            </Button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">
              or sign up with
            </span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(["Google", "Microsoft", "Apple"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => comingSoon(p)}
                className="h-10 rounded-lg border border-border bg-background hover:bg-muted/60 transition-colors flex items-center justify-center gap-1.5 text-xs font-medium"
              >
                {p}
              </button>
            ))}
          </div>

          <div className="mt-6 text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link
              href="/login"
              className="text-primary font-semibold hover:underline"
            >
              Sign in
            </Link>
          </div>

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
              Your data is safe with us. We never share your information with
              third parties.
            </p>
          </div>
        </CardContent>
      </Card>
    </AuthShell>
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
        className={cn(
          "h-3 w-3 shrink-0",
          ok ? "opacity-100" : "opacity-40",
        )}
      />
      <span>{children}</span>
    </div>
  );
}

function InfoRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 text-sm text-muted-foreground">
      <div className="h-6 w-6 rounded-full bg-background border border-border/60 flex items-center justify-center shrink-0 mt-0.5">
        <Mail className="h-3 w-3 text-primary" />
      </div>
      <p className="leading-relaxed">{children}</p>
    </div>
  );
}
