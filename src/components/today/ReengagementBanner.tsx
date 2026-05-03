"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Coffee, PauseCircle } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * ReengagementBanner — Phase 24 (Pillar 10) P-reengage/1.
 *
 * Calm welcome-back banner shown at the top of /student/today when
 * the student returns after ≥2 days away. Plan §4.10's first
 * principle: consistency > intensity, and the product earns long-
 * term consistency by *never* punishing absence.
 *
 * Renders nothing in the active case (< 2 days off) — a totally calm
 * /today is the reward for showing up regularly.
 */

type AbsenceTier = "gentle" | "paused" | "dormant";

type Status =
  | { tier: null; daysSinceLast: number | null }
  | { tier: "paused_by_choice"; pausedUntil: string }
  | { tier: "gentle" | "paused"; daysSinceLast: number; lastSessionAt: string }
  | {
      tier: "dormant";
      daysSinceLast: number;
      lastSessionAt: string;
      personalizedLine: string | null;
    };

type StatusResponse = { status: Status };

export function ReengagementBanner() {
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch("/api/student/reengagement-status");
        if (unmounted || !res.ok) return;
        const json = (await res.json()) as StatusResponse;
        if (unmounted) return;
        setStatus(json.status);
      } catch {
        // Silent — the banner is a nice-to-have, not a blocker.
      }
    })();
    return () => {
      unmounted = true;
    };
  }, []);

  if (!status || status.tier === null) return null;

  // Paused-by-choice gets its own visual treatment with a "Resume now"
  // link straight back to /coach > settings — different from absence
  // banners both in copy and in affordance.
  if (status.tier === "paused_by_choice") {
    return (
      <section
        className="mb-6 flex items-start gap-3 rounded-card border border-border bg-card px-4 py-3 sm:px-5 sm:py-4"
        data-testid="reengagement-banner"
        data-tier="paused_by_choice"
      >
        <PauseCircle className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" aria-hidden />
        <div className="flex-1">
          <p className="text-sm font-semibold text-ink">Atlas is paused.</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            You set a break until {formatPauseDate(status.pausedUntil)}. No
            nudges until then.
          </p>
          <Link
            href="/student/coach"
            className="mt-2 inline-block text-xs font-semibold text-momentum hover:text-momentum-deep"
          >
            Resume now ›
          </Link>
        </div>
      </section>
    );
  }

  const personalized =
    status.tier === "dormant" ? status.personalizedLine : null;
  const copy = copyFor(
    status.tier,
    status.daysSinceLast,
    personalized,
  );

  return (
    <section
      className={cn(
        "mb-6 flex items-start gap-3 rounded-card border px-4 py-3 sm:px-5 sm:py-4",
        status.tier === "gentle"
          ? "border-momentum/30 bg-momentum/5"
          : "border-border bg-card",
      )}
      data-testid="reengagement-banner"
      data-tier={status.tier}
    >
      <Coffee
        className={cn(
          "mt-0.5 h-4 w-4 shrink-0",
          status.tier === "gentle" ? "text-momentum" : "text-ink-muted",
        )}
        aria-hidden
      />
      <div className="flex-1">
        <p className="text-sm font-semibold text-ink">{copy.headline}</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          {copy.sub}
        </p>
      </div>
    </section>
  );
}

function copyFor(
  tier: AbsenceTier,
  daysSinceLast: number,
  personalizedLine: string | null,
): {
  headline: string;
  sub: string;
} {
  if (tier === "gentle") {
    return {
      headline: "Welcome back.",
      sub: `${daysSinceLast} day${daysSinceLast === 1 ? "" : "s"} since your last session — we don't need to make up for it. Just 5 minutes is enough today.`,
    };
  }
  if (tier === "paused") {
    return {
      headline: "Atlas paused your plan.",
      sub: `It's been ${daysSinceLast} days. When you come back, we'll start fresh — no catch-up pressure.`,
    };
  }
  // dormant — Coach-written line when available; static fallback when
  // the agent call failed (preserves the banner instead of nothing).
  if (personalizedLine) {
    return {
      headline: "Welcome back.",
      sub: personalizedLine,
    };
  }
  return {
    headline: "Glad you're back.",
    sub: `It's been ${daysSinceLast} days. Pick a course on your dashboard and we'll ease in.`,
  };
}

function formatPauseDate(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "soon";
  return d.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
