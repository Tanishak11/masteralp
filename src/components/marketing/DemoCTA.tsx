import Link from "next/link";
import { ArrowRight, Play } from "lucide-react";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";

/**
 * UX Wave 8 — "Try the demo" CTA section.
 *
 * Sits between the hero and the pricing/features grid. Encourages
 * any visitor (logged-out or in) to play the fixture-driven /demo
 * before signing up.
 */
export function DemoCTA() {
  return (
    <section className="max-w-7xl mx-auto px-6 py-16 md:py-24">
      <div className="relative rounded-pebble border border-border bg-surface-warm overflow-hidden shadow-depth-3">
        <div className="grid md:grid-cols-[1fr_280px] gap-6 px-6 py-8 md:px-10 md:py-12 items-center">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-momentum-deep">
              Try it before signing up
            </p>
            <h2 className="mt-2 text-3xl md:text-4xl font-bold tracking-tight text-ink-strong">
              Play through a real session.
            </h2>
            <p className="mt-3 text-base text-ink leading-relaxed max-w-xl">
              No login, no setup. Take a fake CS 47 question on Big-O,
              watch the council deliberate, and see how mastery moves.
              Five minutes.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                href="/demo"
                className="inline-flex items-center gap-2 rounded-pill bg-progress text-white px-5 py-2.5 text-sm font-bold shadow-depth-2 hover:opacity-90 transition-opacity"
              >
                <Play className="h-4 w-4" />
                Start the demo
              </Link>
              <Link
                href="/agents"
                className="inline-flex items-center gap-1 text-sm font-semibold text-ink hover:text-ink-strong"
              >
                Or meet the 14 agents <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
          <div className="hidden md:flex justify-center">
            <AtlasMascot pose="encouraging" size={140} animate />
          </div>
        </div>
      </div>
    </section>
  );
}
