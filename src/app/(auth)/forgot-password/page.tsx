"use client";

import { useState } from "react";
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
import { Loader2, ArrowLeft, Mail } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { PadlockIllustration } from "@/components/auth/illustrations";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);

    try {
      await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      setSent(true);
    } catch {
      setSent(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      heroTitle="Forgot your password?"
      heroSubtitle="No worries."
      heroDescription="Enter your email address and we'll send you a link to reset your password."
      illustration={<PadlockIllustration />}
    >
      <Card className="border-0 shadow-none bg-transparent">
        <CardHeader className="px-0 pb-6 text-center space-y-2">
          <CardTitle className="text-2xl font-bold tracking-tight">
            Forgot password?
          </CardTitle>
          <CardDescription className="text-base">
            No worries! Enter your email and we&apos;ll send you a link to reset
            it.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {sent ? (
            <div className="space-y-4">
              <div className="flex items-center justify-center">
                <div className="h-14 w-14 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                  <Mail className="h-7 w-7 text-green-600" />
                </div>
              </div>
              <div className="text-center">
                <p className="text-base font-semibold">Check your email</p>
                <p className="text-sm text-muted-foreground mt-1">
                  If an account exists for{" "}
                  <span className="font-medium">{email}</span>, you&apos;ll
                  receive a password reset link shortly.
                </p>
              </div>
              <Button variant="outline" className="w-full h-11" asChild>
                <Link href="/login">
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back to login
                </Link>
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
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

              <Button
                type="submit"
                className="w-full h-11 brand-gradient border-0 shadow-lg shadow-teal-500/20"
                disabled={loading}
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Sending&hellip;
                  </>
                ) : (
                  "Send Reset Link"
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
          )}

          <div className="mt-8 rounded-xl border border-border/60 bg-muted/40 p-4 space-y-2">
            <p className="text-sm font-semibold">Need help?</p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              If you&apos;re having trouble, our support team is here for you.
            </p>
            <a
              href="mailto:support@masteralp.com"
              className="text-xs text-primary font-medium hover:underline"
            >
              Contact Support
            </a>
          </div>
        </CardContent>
      </Card>
    </AuthShell>
  );
}
