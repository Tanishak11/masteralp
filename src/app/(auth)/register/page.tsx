"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { GraduationCap, Loader2, Mail, ArrowLeft } from "lucide-react";

export default function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"PROFESSOR" | "STUDENT">("PROFESSOR");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSent, setResendSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, role }),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Registration failed");
        setLoading(false);
        return;
      }

      // Don't auto-signIn — when REQUIRE_EMAIL_VERIFICATION is on it will
      // always fail and silently redirect; when it's off, the student
      // never sees the "check your email" message at all. Show the
      // interstitial in both cases — they can click into login when ready.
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

  return (
    <div className="min-h-screen flex bg-background">
      <div className="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 relative overflow-hidden items-center justify-center">
        <div className="relative z-10 px-16 max-w-lg">
          <div className="flex items-center gap-3 mb-10">
            <div className="h-10 w-10 rounded-xl bg-white/10 backdrop-blur flex items-center justify-center ring-1 ring-white/20">
              <GraduationCap className="h-5 w-5 text-white" />
            </div>
            <span className="text-2xl font-semibold text-white tracking-tight">MasterAlp</span>
          </div>
          <h1 className="text-4xl font-bold text-white mb-4 leading-[1.15] tracking-tight">
            Every student deserves
            <br /><span className="text-white/50">a path to mastery.</span>
          </h1>
          <p className="text-slate-400 text-lg leading-relaxed">
            Create your account to start building courses, assessments, and personalized learning pathways.
          </p>
        </div>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-teal-900/25 via-transparent to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-slate-700/50 to-transparent" />
      </div>

      <div className="flex-1 flex items-center justify-center p-8">
        <div className="w-full max-w-[400px]">
          <div className="lg:hidden flex items-center mb-8">
            <img src="/logo-horizontal.png" alt="MasterAlp" className="h-24 w-auto" />
          </div>

          {registered ? (
            <Card className="border-0 shadow-none">
              <CardHeader className="px-0 pb-6">
                <CardTitle className="text-2xl font-semibold tracking-tight">
                  Check your email
                </CardTitle>
                <CardDescription>
                  Activate your account to sign in.
                </CardDescription>
              </CardHeader>
              <CardContent className="px-0 space-y-4">
                <div className="flex items-center justify-center pt-2">
                  <div className="h-12 w-12 rounded-full bg-teal-100 dark:bg-teal-900/30 flex items-center justify-center">
                    <Mail className="h-6 w-6 text-teal-700" />
                  </div>
                </div>
                <p className="text-sm text-center text-muted-foreground">
                  We sent a verification link to{" "}
                  <span className="font-medium text-foreground">{email}</span>.
                  Click it to activate your account — it expires in 24 hours.
                </p>
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 dark:border-amber-900/40 dark:bg-amber-950/30">
                  <p className="text-xs text-amber-900 dark:text-amber-200">
                    <span className="font-medium">Don&rsquo;t see it?</span>{" "}
                    Check your spam folder — first-time emails from new senders
                    sometimes land there.
                  </p>
                </div>
                <Button className="w-full h-11" asChild>
                  <Link href="/login">Continue to sign in</Link>
                </Button>
                {resendSent ? (
                  <p className="text-xs text-center text-muted-foreground">
                    Sent — check your inbox.
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={resendLoading}
                    className="w-full text-xs text-muted-foreground hover:text-primary transition-colors disabled:opacity-50"
                  >
                    {resendLoading ? (
                      <span className="inline-flex items-center">
                        <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                        Sending&hellip;
                      </span>
                    ) : (
                      "Didn't get it? Resend verification email"
                    )}
                  </button>
                )}
                <div className="text-center">
                  <Link
                    href="/register"
                    onClick={() => {
                      setRegistered(false);
                      setResendSent(false);
                    }}
                    className="text-xs text-muted-foreground hover:text-primary transition-colors"
                  >
                    <ArrowLeft className="inline mr-1 h-3 w-3" />
                    Wrong email? Start over
                  </Link>
                </div>
              </CardContent>
            </Card>
          ) : (
          <Card className="border-0 shadow-none">
            <CardHeader className="px-0">
              <CardTitle className="text-2xl font-semibold">Create your account</CardTitle>
              <CardDescription className="text-base">
                Get started with MasterAlp in seconds
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0">
              <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                  <div className="bg-destructive/10 text-destructive text-sm rounded-lg px-4 py-3">
                    {error}
                  </div>
                )}

                <div className="space-y-3">
                  <Label>I am a...</Label>
                  <RadioGroup
                    value={role}
                    onValueChange={(val) => setRole(val as "PROFESSOR" | "STUDENT")}
                    className="grid grid-cols-2 gap-3"
                  >
                    <Label
                      htmlFor="role-professor"
                      className={`flex items-center justify-center rounded-lg border-2 px-4 py-3 cursor-pointer transition-colors ${
                        role === "PROFESSOR"
                          ? "border-primary bg-primary/5"
                          : "border-border hover:border-border/80"
                      }`}
                    >
                      <RadioGroupItem value="PROFESSOR" id="role-professor" className="sr-only" />
                      <span className="font-medium text-sm">Professor</span>
                    </Label>
                    <Label
                      htmlFor="role-student"
                      className={`flex items-center justify-center rounded-lg border-2 px-4 py-3 cursor-pointer transition-colors ${
                        role === "STUDENT"
                          ? "border-primary bg-primary/5"
                          : "border-border hover:border-border/80"
                      }`}
                    >
                      <RadioGroupItem value="STUDENT" id="role-student" className="sr-only" />
                      <span className="font-medium text-sm">Student</span>
                    </Label>
                  </RadioGroup>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="name">Full name</Label>
                  <Input
                    id="name"
                    placeholder="Dr. Jane Smith"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    className="h-11"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="you@university.edu"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="h-11"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                    className="h-11"
                  />
                </div>

                <Button type="submit" className="w-full h-11" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Creating account...
                    </>
                  ) : (
                    "Create account"
                  )}
                </Button>
              </form>

              <div className="mt-6 text-center text-sm text-muted-foreground">
                Already have an account?{" "}
                <Link href="/login" className="text-primary font-medium hover:underline">
                  Sign in
                </Link>
              </div>
            </CardContent>
          </Card>
          )}
        </div>
      </div>
    </div>
  );
}
