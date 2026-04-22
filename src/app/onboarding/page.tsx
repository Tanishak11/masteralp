"use client";

import { useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GraduationCap, ArrowRight, Loader2, BookOpen, Target, Sparkles } from "lucide-react";
import { toast } from "sonner";

type Step = "welcome" | "profile" | "goals" | "ready";

export default function OnboardingPage() {
  const { data: session, update } = useSession();
  const router = useRouter();
  const [step, setStep] = useState<Step>("welcome");
  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState({
    preferredName: session?.user?.name?.split(" ")[0] ?? "",
    studyStyle: "",
    weeklyGoalHours: "5",
  });

  const role = (session?.user as Record<string, unknown> | undefined)?.role as string | undefined;

  async function handleComplete() {
    setLoading(true);
    try {
      const res = await fetch("/api/user/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      if (!res.ok) {
        // Stale JWT pointing at a deleted user — clear the session and
        // send the user to /login so they're not stuck in an onboarding
        // loop they can never complete.
        if (res.status === 401) {
          const body = await res.json().catch(() => null);
          if (body?.code === "SESSION_USER_DELETED") {
            toast.error("Your session expired. Please sign in again.");
            await signOut({ callbackUrl: "/login" });
            return;
          }
        }
        throw new Error("Failed");
      }
      await update();
      if (role === "PROFESSOR" || role === "TEACHING_ASSISTANT") {
        router.push("/professor/overview");
      } else if (role === "UNIVERSITY_ADMIN") {
        router.push("/admin/overview");
      } else if (role === "MASTERALP_STAFF") {
        router.push("/ops");
      } else {
        router.push("/student/dashboard");
      }
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const steps: Step[] = ["welcome", "profile", "goals", "ready"];
  const currentStepIndex = steps.indexOf(step);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-lg">
        <div className="mb-8 text-center">
          <img src="/logo-horizontal.png" alt="MasterAlp" className="mx-auto mb-5 h-28 w-auto" />
          <h1 className="text-2xl font-semibold tracking-tight">Welcome to MasterAlp</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Let&apos;s set you up for success.</p>
        </div>

        <div className="mb-6 flex items-center justify-center gap-2">
          {steps.map((s, i) => (
            <div
              key={s}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                currentStepIndex >= i
                  ? "bg-primary w-10"
                  : "bg-muted w-8"
              }`}
            />
          ))}
        </div>

        {step === "welcome" && (
          <Card>
            <CardContent className="py-8 text-center space-y-4">
              <div className="mx-auto grid max-w-sm grid-cols-3 gap-4">
                <div className="flex flex-col items-center gap-2 rounded-xl border p-4">
                  <Target className="h-6 w-6 text-primary" />
                  <p className="text-xs font-medium">Identify gaps</p>
                </div>
                <div className="flex flex-col items-center gap-2 rounded-xl border p-4">
                  <BookOpen className="h-6 w-6 text-primary" />
                  <p className="text-xs font-medium">Guided practice</p>
                </div>
                <div className="flex flex-col items-center gap-2 rounded-xl border p-4">
                  <Sparkles className="h-6 w-6 text-primary" />
                  <p className="text-xs font-medium">Track mastery</p>
                </div>
              </div>
              <p className="text-sm text-muted-foreground max-w-xs mx-auto">
                MasterAlp helps you understand exactly where you stand and gives you a
                personalized plan to improve.
              </p>
              <Button className="mt-4" onClick={() => setStep("profile")}>
                Get started
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </CardContent>
          </Card>
        )}

        {step === "profile" && (
          <Card>
            <CardContent className="py-8 space-y-5">
              <div>
                <h2 className="text-lg font-semibold mb-1">Quick intro</h2>
                <p className="text-sm text-muted-foreground">
                  We&apos;ll use this to personalize your experience.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="name">What should we call you?</Label>
                <Input
                  id="name"
                  value={profile.preferredName}
                  onChange={(e) => setProfile({ ...profile, preferredName: e.target.value })}
                  placeholder="Your first name"
                />
              </div>
              <div className="space-y-2">
                <Label>How do you learn best?</Label>
                <Select
                  value={profile.studyStyle}
                  onValueChange={(v) => setProfile({ ...profile, studyStyle: v ?? "" })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Pick a style" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="visual">Visual (diagrams, charts)</SelectItem>
                    <SelectItem value="practice">Practice-first (problems)</SelectItem>
                    <SelectItem value="reading">Reading (text explanations)</SelectItem>
                    <SelectItem value="mixed">Mixed / No preference</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex justify-end">
                <Button onClick={() => setStep("goals")}>
                  Next
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === "goals" && (
          <Card>
            <CardContent className="py-8 space-y-5">
              <div>
                <h2 className="text-lg font-semibold mb-1">Study goals</h2>
                <p className="text-sm text-muted-foreground">
                  Set a weekly target to build momentum.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Hours per week for this platform</Label>
                <Select
                  value={profile.weeklyGoalHours}
                  onValueChange={(v) => setProfile({ ...profile, weeklyGoalHours: v ?? "5" })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="2">~2 hours (light)</SelectItem>
                    <SelectItem value="5">~5 hours (moderate)</SelectItem>
                    <SelectItem value="8">~8 hours (intensive)</SelectItem>
                    <SelectItem value="12">~12+ hours (serious)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex justify-between">
                <Button variant="outline" onClick={() => setStep("profile")}>
                  Back
                </Button>
                <Button onClick={() => setStep("ready")}>
                  Next
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === "ready" && (
          <Card>
            <CardContent className="py-8 text-center space-y-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-success/10">
                <Sparkles className="h-6 w-6 text-success" />
              </div>
              <h2 className="text-lg font-semibold">You&apos;re all set, {profile.preferredName}!</h2>
              <p className="text-sm text-muted-foreground max-w-xs mx-auto">
                Your profile is ready. After your first assessment, you&apos;ll get a personalized
                study plan targeting your specific weak areas.
              </p>
              <Button onClick={handleComplete} disabled={loading} size="lg">
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Go to dashboard
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
