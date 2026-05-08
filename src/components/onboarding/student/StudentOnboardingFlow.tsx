"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { toast } from "sonner";
import { OnboardingWizard, type OnboardingStepDef } from "../OnboardingWizard";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { CheckCircle2 } from "lucide-react";

/**
 * UX Wave 6 — Student onboarding (7 steps, mascot-narrated).
 *
 * Replaces the prior 4-step wizard. New steps: Atlas-introduction
 * (council), Privacy-preview (3 toggles), Notifications (channels +
 * quiet hours). Final step calls /api/user/onboarding which:
 *   - sets User.onboardedAt
 *   - merges all collected data into User.preferences via the
 *     preferences service (legacy fields preserved).
 */

type FocusArea =
  | "Ace exams"
  | "Build deep concepts"
  | "Improve grades"
  | "Learn new skills"
  | "Earn a certification"
  | "Research";

const FOCUS_AREAS: FocusArea[] = [
  "Ace exams",
  "Build deep concepts",
  "Improve grades",
  "Learn new skills",
  "Earn a certification",
  "Research",
];

interface OnboardingState {
  preferredName: string;
  focusAreas: FocusArea[];
  weeklyGoal: "2" | "5" | "8" | "12";
  studyStyle: "visual" | "practice" | "reading" | "mixed" | "";
  pauseAtlas: boolean;
  retentionDays: 30 | 90 | 180 | 365;
  visibility: "public" | "school" | "private";
  emailEnabled: boolean;
  smsEnabled: boolean;
  pushEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string; // "HH:MM"
  quietHoursEnd: string; // "HH:MM"
}

const DEFAULTS: OnboardingState = {
  preferredName: "",
  focusAreas: [],
  weeklyGoal: "5",
  studyStyle: "mixed",
  pauseAtlas: false,
  retentionDays: 365,
  visibility: "school",
  emailEnabled: true,
  smsEnabled: false,
  pushEnabled: false,
  quietHoursEnabled: false,
  quietHoursStart: "22:00",
  quietHoursEnd: "07:00",
};

export function StudentOnboardingFlow() {
  const { data: session, update } = useSession();
  const router = useRouter();
  const [state, setState] = useState<OnboardingState>({
    ...DEFAULTS,
    preferredName: session?.user?.name?.split(" ")[0] ?? "",
  });

  function patch(p: Partial<OnboardingState>) {
    setState((s) => ({ ...s, ...p }));
  }

  async function handleFinish() {
    const payload = {
      preferredName: state.preferredName,
      focusAreas: state.focusAreas,
      weeklyGoalHours: state.weeklyGoal,
      studyStyle: state.studyStyle,
      preferences: {
        privacy: {
          pauseAtlas: state.pauseAtlas,
          retentionDays: {
            sessions: state.retentionDays,
            photos: state.retentionDays,
            voiceTranscripts: state.retentionDays,
            agentMemory: state.retentionDays,
          },
          visibility: {
            profile: state.visibility,
            streak: state.visibility === "public" ? "school" : state.visibility,
            handle: state.visibility,
          },
        },
        notification: {
          channels: {
            email: state.emailEnabled,
            sms: state.smsEnabled,
            push: state.pushEnabled,
          },
          quietHours: {
            enabled: state.quietHoursEnabled,
            startMinute: clockToMinute(state.quietHoursStart),
            endMinute: clockToMinute(state.quietHoursEnd),
          },
        },
      },
    };
    try {
      const res = await fetch("/api/user/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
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
      const role = (session?.user as { role?: string } | undefined)?.role;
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
    }
  }

  const steps: OnboardingStepDef[] = [
    {
      id: "welcome",
      mascot: "waving",
      title: "Hi, I'm Atlas.",
      narration:
        "I'll learn how you learn — and meet you where you are. This setup takes about ninety seconds.",
      render: () => null,
    },
    {
      id: "profile",
      mascot: "encouraging",
      title: "What should I call you?",
      narration:
        "Whatever feels natural — first name, nickname, or a handle. You can change it later.",
      render: () => (
        <div className="max-w-md mx-auto">
          <Label htmlFor="preferred-name" className="text-sm font-semibold">
            Preferred name
          </Label>
          <Input
            id="preferred-name"
            value={state.preferredName}
            onChange={(e) => patch({ preferredName: e.target.value })}
            placeholder="e.g. Karan"
            className="h-11 mt-2 rounded-pill"
            autoFocus
          />
        </div>
      ),
    },
    {
      id: "goals",
      mascot: "thinking",
      title: "What are you working toward?",
      narration:
        "Pick up to three. I'll prioritize the work I show you each day around these.",
      render: () => (
        <div className="max-w-xl mx-auto space-y-5">
          <div className="flex flex-wrap justify-center gap-2">
            {FOCUS_AREAS.map((goal) => {
              const selected = state.focusAreas.includes(goal);
              return (
                <button
                  key={goal}
                  type="button"
                  onClick={() =>
                    patch({
                      focusAreas: selected
                        ? state.focusAreas.filter((g) => g !== goal)
                        : state.focusAreas.length >= 3
                          ? state.focusAreas
                          : [...state.focusAreas, goal],
                    })
                  }
                  className={cn(
                    "rounded-pill border px-4 py-2 text-sm font-medium transition-colors",
                    selected
                      ? "border-progress bg-progress-soft text-progress-deep"
                      : "border-border bg-surface-canvas hover:bg-surface-warm/50 text-ink",
                  )}
                >
                  {goal}
                </button>
              );
            })}
          </div>
          <div className="grid sm:grid-cols-2 gap-4 pt-2">
            <div>
              <Label className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Weekly study goal
              </Label>
              <Select
                value={state.weeklyGoal}
                onValueChange={(v) => patch({ weeklyGoal: v as OnboardingState["weeklyGoal"] })}
              >
                <SelectTrigger className="mt-1 rounded-pill">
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
            <div>
              <Label className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Learning style
              </Label>
              <Select
                value={state.studyStyle}
                onValueChange={(v) => patch({ studyStyle: v as OnboardingState["studyStyle"] })}
              >
                <SelectTrigger className="mt-1 rounded-pill">
                  <SelectValue placeholder="Pick a style" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="visual">Visual (diagrams)</SelectItem>
                  <SelectItem value="practice">Practice-first</SelectItem>
                  <SelectItem value="reading">Reading-heavy</SelectItem>
                  <SelectItem value="mixed">Mixed</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: "atlas-intro",
      mascot: "thinking",
      title: "How Atlas works",
      accessory: "graduation-cap",
      narration:
        "Fourteen specialists collaborate behind every session — a strategist plans the week, an examiner picks the next question, a verifier double-checks your answers. You'll always see why I made a choice.",
      render: () => null,
    },
    {
      id: "privacy",
      mascot: "encouraging",
      title: "Your privacy, your call",
      narration:
        "You control what I see and how long I keep it. Three quick toggles to start; the rest lives in Settings.",
      render: () => (
        <div className="max-w-xl mx-auto space-y-3">
          <ToggleRow
            title="Pause Atlas at any time"
            desc="Stops nudges and the planning loop until you switch it back on."
            checked={state.pauseAtlas}
            onChange={(v) => patch({ pauseAtlas: v })}
          />
          <SelectRow
            title="Default retention"
            desc="How long Atlas keeps your sessions, photos, and tutor transcripts."
            value={String(state.retentionDays)}
            onChange={(v) => patch({ retentionDays: Number(v) as OnboardingState["retentionDays"] })}
            options={[
              { value: "30", label: "30 days" },
              { value: "90", label: "90 days" },
              { value: "180", label: "180 days" },
              { value: "365", label: "1 year" },
            ]}
          />
          <SelectRow
            title="Profile visibility"
            desc="Who can see your handle and progress page."
            value={state.visibility}
            onChange={(v) => patch({ visibility: v as OnboardingState["visibility"] })}
            options={[
              { value: "private", label: "Just me" },
              { value: "school", label: "My school" },
              { value: "public", label: "Public" },
            ]}
          />
        </div>
      ),
    },
    {
      id: "notifications",
      mascot: "encouraging",
      title: "How should I reach you?",
      narration:
        "Pick the channels that work for you. SMS and push are coming soon — toggle them on now and I'll wake them up when they're ready.",
      render: () => (
        <div className="max-w-xl mx-auto space-y-3">
          <ToggleRow
            title="Email"
            desc="Daily digest + nudges that need your attention."
            checked={state.emailEnabled}
            onChange={(v) => patch({ emailEnabled: v })}
          />
          <ToggleRow
            title="SMS"
            desc="Coming soon — toggle now to opt in."
            checked={state.smsEnabled}
            onChange={(v) => patch({ smsEnabled: v })}
            badge="Coming soon"
          />
          <ToggleRow
            title="Push notifications"
            desc="Coming soon — toggle now to opt in."
            checked={state.pushEnabled}
            onChange={(v) => patch({ pushEnabled: v })}
            badge="Coming soon"
          />
          <div className="pt-2 rounded-tile border border-border bg-surface-canvas px-4 py-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-ink-strong">Quiet hours</p>
                <p className="text-xs text-ink-muted">
                  I won&apos;t ping you between these times.
                </p>
              </div>
              <Switch
                checked={state.quietHoursEnabled}
                onCheckedChange={(v: boolean) => patch({ quietHoursEnabled: v })}
                aria-label="Enable quiet hours"
              />
            </div>
            {state.quietHoursEnabled && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <ClockInput
                  label="Starts"
                  value={state.quietHoursStart}
                  onChange={(v) => patch({ quietHoursStart: v })}
                />
                <ClockInput
                  label="Ends"
                  value={state.quietHoursEnd}
                  onChange={(v) => patch({ quietHoursEnd: v })}
                />
              </div>
            )}
          </div>
        </div>
      ),
    },
    {
      id: "ready",
      mascot: "summit-flag",
      title: "Ready when you are.",
      narration:
        "I'll show you your first mission and a tour of the path. You can take it slowly — I'm patient.",
      render: () => (
        <div className="max-w-xs mx-auto mt-2 space-y-2 text-left">
          <ReadyRow>Profile created</ReadyRow>
          <ReadyRow>Privacy preferences saved</ReadyRow>
          <ReadyRow>Study plan primed</ReadyRow>
        </div>
      ),
      nextLabel: "Take me to Atlas",
    },
  ];

  return (
    <OnboardingWizard
      steps={steps}
      onFinish={handleFinish}
      onSkip={() => router.push("/student/dashboard")}
    />
  );
}

function ToggleRow({
  title,
  desc,
  checked,
  onChange,
  badge,
}: {
  title: string;
  desc: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  badge?: string;
}) {
  return (
    <div className="flex items-center justify-between rounded-tile border border-border bg-surface-canvas px-4 py-3">
      <div className="min-w-0 pr-3">
        <p className="text-sm font-semibold text-ink-strong flex items-center gap-2">
          {title}
          {badge && (
            <span className="rounded-pill bg-thinking-soft text-thinking px-2 py-0.5 text-[10px] font-bold uppercase">
              {badge}
            </span>
          )}
        </p>
        <p className="text-xs text-ink-muted mt-0.5">{desc}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} />
    </div>
  );
}

function SelectRow({
  title,
  desc,
  value,
  onChange,
  options,
}: {
  title: string;
  desc: string;
  value: string;
  onChange: (v: string | null) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="flex items-center justify-between rounded-tile border border-border bg-surface-canvas px-4 py-3 gap-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink-strong">{title}</p>
        <p className="text-xs text-ink-muted mt-0.5">{desc}</p>
      </div>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="w-[140px] rounded-pill">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ClockInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
        {label}
      </span>
      <input
        type="time"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-pill border border-border bg-surface-elevated px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-progress"
      />
    </label>
  );
}

function ReadyRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 text-sm text-ink">
      <CheckCircle2 className="h-4 w-4 text-progress shrink-0" />
      <span>{children}</span>
    </div>
  );
}

function clockToMinute(clock: string): number {
  const [h, m] = clock.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return Math.min(1439, Math.max(0, (h ?? 0) * 60 + (m ?? 0)));
}
