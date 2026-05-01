"use client";

import Link from "next/link";
import { CheckCircle2, ArrowRight } from "lucide-react";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { StreamingText } from "@/components/streaming/StreamingText";
import { SaveProgressCTA } from "./SaveProgressCTA";
import { DEMO_COMPLETE_REASONS } from "@/lib/demo/fixtures";

/**
 * UX Wave 8 — /demo final screen.
 *
 * Mascot in summit-flag pose, three reasons Atlas would have picked
 * the next concept (memoization), and the registration CTA. Also
 * surfaces the spectacle skip-to links.
 */
export function DemoComplete() {
  return (
    <div className="max-w-2xl mx-auto px-4 py-12 text-center">
      <AtlasMascot pose="summit-flag" size={140} animate />
      <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-muted">
        Demo complete
      </p>
      <h1 className="mt-2 text-3xl md:text-4xl font-bold tracking-tight text-ink-strong">
        That&apos;s how Atlas picks your next move.
      </h1>
      <p className="mt-3 text-base text-ink leading-relaxed max-w-xl mx-auto">
        <StreamingText
          text="In a real session, this loop runs continuously — the council watches your work, your confidence, and your mastery, and chooses what's next."
        />
      </p>

      <ul className="mt-8 max-w-md mx-auto space-y-2 text-left">
        {DEMO_COMPLETE_REASONS.map((reason) => (
          <li key={reason} className="flex items-start gap-2 text-sm text-ink leading-relaxed">
            <CheckCircle2 className="h-4 w-4 text-progress shrink-0 mt-0.5" />
            <span>{reason}</span>
          </li>
        ))}
      </ul>

      <div className="mt-10 flex flex-col items-center gap-3">
        <SaveProgressCTA variant="primary" />
        <p className="text-xs text-ink-muted">
          Or peek at the spectacle:
        </p>
        <div className="flex flex-wrap justify-center gap-3 text-sm font-semibold">
          <Link href="/agents" className="text-momentum-deep hover:underline inline-flex items-center gap-1">
            Meet the 14 agents <ArrowRight className="h-3 w-3" />
          </Link>
          <Link href="/" className="text-ink-muted hover:text-ink-strong inline-flex items-center gap-1">
            Back to home <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </div>
  );
}
