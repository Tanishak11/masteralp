import Link from "next/link";
import { ArrowRight, Sparkles, AlertTriangle, Clock, Award, BookOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { SnoozeMenu } from "./SnoozeMenu";

/**
 * UX Wave 2 — single inbox card.
 *
 * Renders one Atlas-Pings nudge as a calm card with: kind icon, urgency
 * pill, headline, body (truncated), primary CTA (when the payload carries
 * one), snooze menu. Long-press / shift-click on mobile-touch surfaces
 * opens the "Why?" sheet (wired in W3).
 */

export type NudgeShape = {
  id: string;
  kind: string;
  urgency: "LOW" | "MEDIUM" | "HIGH";
  payload: Record<string, unknown>;
  scheduledAt: Date;
  courseCode?: string | null;
};

const KIND_META: Record<
  string,
  { label: string; icon: typeof Sparkles; tint: string }
> = {
  FORGETTING: { label: "Refresh memory",  icon: Clock,         tint: "bg-momentum-soft text-momentum-deep" },
  DEADLINE:   { label: "Upcoming exam",   icon: AlertTriangle, tint: "bg-destructive/10 text-destructive" },
  WIN_CELEBRATION: { label: "Win unlocked", icon: Award,       tint: "bg-summit-soft   text-summit" },
  STREAK_SAVE: { label: "Streak save",    icon: Sparkles,      tint: "bg-progress-soft text-progress-deep" },
  PATTERN_ALERT: { label: "Pattern",      icon: AlertTriangle, tint: "bg-momentum-soft text-momentum-deep" },
};

function metaFor(kind: string) {
  return (
    KIND_META[kind] ?? {
      label: "Atlas",
      icon: BookOpen,
      tint: "bg-thinking-soft text-thinking",
    }
  );
}

export function InboxCard({ nudge }: { nudge: NudgeShape }) {
  const meta = metaFor(nudge.kind);
  const headline = pickString(nudge.payload.headline) ?? "Atlas left you a note";
  const body = pickString(nudge.payload.body);
  const primaryHref = pickString(nudge.payload.actionHref);
  const primaryLabel = pickString(nudge.payload.actionLabel) ?? "Open";

  return (
    <li
      className={cn(
        "group flex flex-col gap-3 rounded-card border border-border bg-card",
        "p-4 sm:p-5 shadow-depth-1 transition-shadow ease-snap hover:shadow-depth-2",
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-pill",
            meta.tint,
          )}
        >
          <meta.icon className="h-4 w-4" strokeWidth={2} />
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap text-[10px] font-bold uppercase tracking-widest text-ink-muted">
            <span>{meta.label}</span>
            {nudge.urgency !== "LOW" && (
              <Badge
                variant="outline"
                className={cn(
                  "rounded-pill text-[9px] font-bold uppercase tracking-widest",
                  nudge.urgency === "HIGH"
                    ? "border-destructive/40 text-destructive bg-destructive/5"
                    : "border-momentum/40 text-momentum-deep bg-momentum-soft",
                )}
              >
                {nudge.urgency}
              </Badge>
            )}
            {nudge.courseCode && (
              <span className="text-ink-subtle font-mono normal-case">
                · {nudge.courseCode}
              </span>
            )}
          </div>
          <h3 className="mt-1 text-base font-bold tracking-tight text-ink-strong">
            {headline}
          </h3>
          {body && (
            <p className="mt-1 text-sm leading-snug text-ink line-clamp-3">{body}</p>
          )}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        <SnoozeMenu nudgeId={nudge.id} />
        {primaryHref && (
          <Link
            href={primaryHref}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-pill px-4 py-1.5 text-[12px] font-semibold",
              "brand-gradient text-white border-0 shadow-depth-1 transition-shadow ease-snap hover:shadow-depth-2",
            )}
          >
            {primaryLabel} <ArrowRight className="h-3 w-3" />
          </Link>
        )}
      </div>
    </li>
  );
}

function pickString(v: unknown): string | undefined {
  return typeof v === "string" && v.trim().length > 0 ? v : undefined;
}
