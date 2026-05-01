import Link from "next/link";
import { cn } from "@/lib/utils";
import {
  BookOpen,
  Compass,
  HelpCircle,
  Pencil,
  AlarmClock,
  ScrollText,
  Sparkles,
  Mic,
} from "lucide-react";

/**
 * UX Wave 2 — tutor mode pill row.
 *
 * Replaces the old TutorCardGrid landing surface with a horizontal
 * pill-rail of seven modes (six tutor agents + Auto). Auto is the new
 * Tactician-picked mode; for V1 it routes to /lost (a sensible default
 * that asks the student where they're stuck before doing anything).
 *
 * The mic-icon badge on Auto signals the future voice surface (Phase 10
 * was retired; the icon remains to preserve the planned chrome).
 */

type Mode = {
  href: string;
  icon: typeof BookOpen;
  label: string;
  blurb: string;
  tint: string;
  showsMic?: boolean;
};

export function ModePillRow({ courseId }: { courseId: string }) {
  const modes: Mode[] = [
    { href: `/student/courses/${courseId}/mastery-path/tutor/explain`, icon: BookOpen,    label: "Explain",  blurb: "Plain-language walkthrough",  tint: "bg-progress-soft  text-progress-deep" },
    { href: `/student/courses/${courseId}/mastery-path/tutor/lost`,    icon: Compass,     label: "I'm lost", blurb: "Pick up from where you froze", tint: "bg-momentum-soft  text-momentum-deep" },
    { href: `/student/courses/${courseId}/mastery-path/tutor/quiz`,    icon: HelpCircle,  label: "Quiz me",  blurb: "Quick adaptive practice",      tint: "bg-thinking-soft  text-thinking" },
    { href: `/student/courses/${courseId}/mastery-path/tutor/homework`,icon: Pencil,      label: "Homework", blurb: "Socratic — no shortcuts",      tint: "bg-summit-soft    text-summit" },
    { href: `/student/courses/${courseId}/mastery-path/tutor/cram`,    icon: AlarmClock,  label: "Cram",     blurb: "Focused exam-eve refresh",     tint: "bg-destructive/10 text-destructive" },
    { href: `/student/courses/${courseId}/mastery-path/tutor/guide`,   icon: ScrollText,  label: "Guide",    blurb: "Synthesize a topic to one doc", tint: "bg-accent         text-accent-foreground" },
    { href: `/student/courses/${courseId}/mastery-path/tutor/lost?auto=1`, icon: Sparkles, label: "Auto",   blurb: "Atlas picks the mode",          tint: "bg-spark/15 text-spark", showsMic: true },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {modes.map((m, i) => (
        <Link
          key={m.href}
          href={m.href}
          className={cn(
            "group flex items-start gap-3 rounded-card border border-border bg-card p-4",
            "shadow-depth-1 hover:shadow-depth-2 transition-shadow ease-snap animate-in-up",
            `stagger-${(i % 6) + 1}`,
          )}
        >
          <span className={cn("flex h-10 w-10 items-center justify-center rounded-pill shrink-0", m.tint)}>
            <m.icon className="h-4 w-4" strokeWidth={2} />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-base font-bold text-ink-strong tracking-tight flex items-center gap-1.5">
              {m.label}
              {m.showsMic && (
                <span title="Voice mode coming back in W7" className="text-ink-subtle">
                  <Mic className="h-3 w-3" />
                </span>
              )}
            </p>
            <p className="mt-0.5 text-xs text-ink-muted leading-snug">{m.blurb}</p>
          </div>
        </Link>
      ))}
    </div>
  );
}
