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
import {
  ArrowRight,
  ArrowLeft,
  Loader2,
  CheckCircle2,
  Check,
} from "lucide-react";
import { toast } from "sonner";
import { RocketIllustration } from "@/components/auth/illustrations";
import { cn } from "@/lib/utils";

type Step = "welcome" | "profile" | "goals" | "ready";

const STEPS: {
  key: Step;
  label: string;
  badge: string;
}[] = [
  { key: "welcome", label: "Role & Goals", badge: "1" },
  { key: "profile", label: "Course Setup", badge: "2" },
  { key: "goals", label: "Preferences", badge: "3" },
  { key: "ready", label: "Ready to Go", badge: "4" },
];

const DAILY_TO_WEEKLY: Record<string, string> = {
  // daily hour bucket → weekly equivalent (used for /api/user/onboarding payload)
  "1-2": "5",
  "3-4": "12",
  "5-6": "18",
  "7+": "25",
};

export default function OnboardingPage() {
  const { data: session, update } = useSession();
  const router = useRouter();
  const [step, setStep] = useState<Step>("welcome");
  const [loading, setLoading] = useState(false);
  const [preferredName, setPreferredName] = useState(
    session?.user?.name?.split(" ")[0] ?? "",
  );
  const [studyStyle, setStudyStyle] = useState("");
  const [dailyStudy, setDailyStudy] = useState<"1-2" | "3-4" | "5-6" | "7+">(
    "3-4",
  );
  const [focusAreas, setFocusAreas] = useState<string[]>([]);

  const role = (session?.user as Record<string, unknown> | undefined)?.role as
    | string
    | undefined;

  const currentStepIndex = STEPS.findIndex((s) => s.key === step);

  async function handleComplete() {
    setLoading(true);
    try {
      const weeklyGoalHours = DAILY_TO_WEEKLY[dailyStudy] ?? "5";
      const res = await fetch("/api/user/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferredName,
          studyStyle,
          weeklyGoalHours,
        }),
      });
      if (!res.ok) {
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

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4 sm:p-8">
      <div className="w-full max-w-3xl">
        {/* Brand mark */}
        <div className="mb-8 flex justify-center">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-teal-400 to-blue-500 flex items-center justify-center shadow-lg shadow-teal-500/30">
              <span className="text-white text-lg font-bold">M</span>
            </div>
            <span className="text-xl font-bold tracking-tight">MasterAlp</span>
          </div>
        </div>

        {/* Horizontal stepper */}
        <div className="mb-10">
          <ol className="flex items-center justify-between gap-2">
            {STEPS.map((s, i) => {
              const isActive = s.key === step;
              const isDone = i < currentStepIndex;
              return (
                <li
                  key={s.key}
                  className="flex-1 flex items-center gap-2 min-w-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={cn(
                        "h-8 w-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 transition-colors",
                        isActive &&
                          "bg-primary text-primary-foreground ring-4 ring-primary/15",
                        isDone && "bg-primary text-primary-foreground",
                        !isActive &&
                          !isDone &&
                          "bg-muted text-muted-foreground",
                      )}
                    >
                      {isDone ? <Check className="h-4 w-4" /> : s.badge}
                    </div>
                    <span
                      className={cn(
                        "text-xs font-medium truncate",
                        isActive || isDone
                          ? "text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      {s.label}
                    </span>
                  </div>
                  {i < STEPS.length - 1 && (
                    <div
                      className={cn(
                        "flex-1 h-px hidden sm:block",
                        isDone ? "bg-primary" : "bg-border",
                      )}
                    />
                  )}
                </li>
              );
            })}
          </ol>
        </div>

        {/* Step content */}
        {step === "welcome" && (
          <Card className="border-border/60">
            <CardContent className="py-10 sm:py-12 px-6 sm:px-10">
              <div className="text-center space-y-3 mb-8">
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  Let&apos;s get started!
                </h2>
                <p className="text-sm text-muted-foreground">
                  Tell us what you want to achieve with MasterAlp.
                </p>
              </div>
              <div className="mt-8 space-y-4 max-w-xl mx-auto">
                <p className="text-sm font-medium">
                  Your Goals{" "}
                  <span className="text-muted-foreground font-normal">
                    (Select up to 3)
                  </span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {[
                    "Ace Exams",
                    "Build Concepts",
                    "Improve Grades",
                    "Learn New Skills",
                    "Certification",
                    "Research",
                  ].map((goal) => (
                    <button
                      key={goal}
                      type="button"
                      onClick={() =>
                        setFocusAreas((cur) =>
                          cur.includes(goal)
                            ? cur.filter((g) => g !== goal)
                            : cur.length >= 3
                              ? cur
                              : [...cur, goal],
                        )
                      }
                      className={cn(
                        "px-4 py-2 rounded-full text-xs font-medium border transition-colors",
                        focusAreas.includes(goal)
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-background hover:bg-muted/60 text-muted-foreground",
                      )}
                    >
                      {goal}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-10 max-w-xl mx-auto">
                <Button
                  className="w-full h-11 brand-gradient border-0 shadow-lg shadow-teal-500/20"
                  onClick={() => setStep("profile")}
                >
                  Continue
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === "profile" && (
          <Card className="border-border/60">
            <CardContent className="py-10 sm:py-12 px-6 sm:px-10 space-y-6 max-w-xl mx-auto">
              <div className="text-center space-y-2">
                <h2 className="text-2xl font-bold tracking-tight">
                  Quick intro
                </h2>
                <p className="text-sm text-muted-foreground">
                  We&apos;ll use this to personalize your experience.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="name">What should we call you?</Label>
                <Input
                  id="name"
                  value={preferredName}
                  onChange={(e) => setPreferredName(e.target.value)}
                  placeholder="Your first name"
                  className="h-11"
                />
              </div>

              <div className="rounded-xl border border-dashed border-border bg-muted/30 p-4 text-center">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                  Course setup · optional
                </p>
                <p className="text-sm text-muted-foreground">
                  You&apos;ll be able to add courses and study materials once you
                  reach your dashboard.
                </p>
              </div>

              <div className="flex justify-between gap-3">
                <Button
                  variant="outline"
                  onClick={() => setStep("welcome")}
                  className="flex-1 h-11"
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back
                </Button>
                <Button
                  className="flex-1 h-11 brand-gradient border-0 shadow-lg shadow-teal-500/20"
                  onClick={() => setStep("goals")}
                >
                  Continue
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === "goals" && (
          <Card className="border-border/60">
            <CardContent className="py-10 sm:py-12 px-6 sm:px-10 space-y-6 max-w-xl mx-auto">
              <div className="text-center space-y-2">
                <h2 className="text-2xl font-bold tracking-tight">
                  How do you like to learn?
                </h2>
                <p className="text-sm text-muted-foreground">
                  We&apos;ll personalize your experience based on your
                  preferences.
                </p>
              </div>

              <div className="space-y-2">
                <Label>Daily Study Time</Label>
                <Select
                  value={dailyStudy}
                  onValueChange={(v) =>
                    setDailyStudy(v as "1-2" | "3-4" | "5-6" | "7+")
                  }
                >
                  <SelectTrigger className="h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1-2">1–2 hours</SelectItem>
                    <SelectItem value="3-4">3–4 hours</SelectItem>
                    <SelectItem value="5-6">5–6 hours</SelectItem>
                    <SelectItem value="7+">7+ hours</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Learning Style</Label>
                <Select
                  value={studyStyle}
                  onValueChange={(v) => setStudyStyle(v ?? "")}
                >
                  <SelectTrigger className="h-11">
                    <SelectValue placeholder="Pick a style" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="visual">
                      Visual (diagrams, charts)
                    </SelectItem>
                    <SelectItem value="practice">
                      Practice-first (problems)
                    </SelectItem>
                    <SelectItem value="reading">
                      Reading (text explanations)
                    </SelectItem>
                    <SelectItem value="mixed">Mixed / No preference</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex justify-between gap-3">
                <Button
                  variant="outline"
                  onClick={() => setStep("profile")}
                  className="flex-1 h-11"
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back
                </Button>
                <Button
                  className="flex-1 h-11 brand-gradient border-0 shadow-lg shadow-teal-500/20"
                  onClick={() => setStep("ready")}
                >
                  Continue
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === "ready" && (
          <Card className="border-border/60 relative overflow-hidden">
            <div className="confetti-burst" aria-hidden />
            <CardContent className="py-10 sm:py-14 px-6 sm:px-10 text-center space-y-5 relative">
              <div className="flex justify-center">
                <RocketIllustration />
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  You&apos;re all set
                  {preferredName ? `, ${preferredName}` : ""}!
                </h2>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  Your personalized learning journey starts now.
                </p>
              </div>

              <div className="max-w-xs mx-auto space-y-2 text-left">
                <ReadyRow>Profile Created</ReadyRow>
                <ReadyRow>Preferences Saved</ReadyRow>
                <ReadyRow>
                  {role === "STUDENT"
                    ? "Study plan primed"
                    : "Workspace ready"}
                </ReadyRow>
              </div>

              <div className="space-y-2 max-w-xs mx-auto pt-2">
                <Button
                  onClick={handleComplete}
                  disabled={loading}
                  className="w-full h-11 brand-gradient border-0 shadow-lg shadow-teal-500/20"
                >
                  {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Go to Dashboard
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
                <button
                  type="button"
                  onClick={() => setStep("goals")}
                  className="w-full text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  <ArrowLeft className="inline mr-1 h-3 w-3" />
                  Back to preferences
                </button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

function ReadyRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 text-sm">
      <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

