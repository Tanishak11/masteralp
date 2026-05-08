import Link from "next/link";

import type { MemoryWhisperEntry } from "@/lib/types/path";

/**
 * MemoryWhisper — plan §3 Part 4.
 *
 * "A single quiet card showing what Atlas remembers about you — pulled
 * from AgentMemory (the highest-confidence MISCONCEPTION, BEHAVIOR, or
 * PREFERENCE entry). Tap → goes to /coach. Subtle. Never shouts."
 *
 * Visual: hairline border, no shadow, small italic-ish typography.
 * It's the system showing it knows you, in one breath.
 *
 * Server component. Returns null when no memory entries exist (the
 * very first time Atlas meets a student).
 */
export function MemoryWhisper({
  entry,
  courseId,
}: {
  entry: MemoryWhisperEntry | null;
  courseId: string;
}) {
  if (!entry) return null;
  return (
    <section className="mx-auto w-full max-w-2xl px-4">
      <Link
        href={`/student/courses/${courseId}/mastery-path/coach`}
        className="
          group block rounded-2xl border border-border/70 px-5 py-4
          transition-colors duration-150
          hover:border-foreground/20 hover:bg-muted/30
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring
        "
        aria-label="Open Atlas's memory"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              Atlas noticed
            </p>
            <p className="text-[15px] leading-relaxed text-foreground/90">
              {entry.shortText}
            </p>
          </div>
          <span
            aria-hidden="true"
            className="
              text-muted-foreground transition-transform duration-150
              group-hover:translate-x-0.5 group-hover:text-foreground
            "
          >
            ›
          </span>
        </div>
      </Link>
    </section>
  );
}
