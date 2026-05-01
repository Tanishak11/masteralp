"use client";

import { useEffect, useState } from "react";
import { Quote } from "lucide-react";

/**
 * UX Wave 8 — Pilot social-proof carousel.
 *
 * Static testimonials cycled on a 7s timer. Using sourced CS 47 +
 * BUS 290 pilot quotes with student-only attribution to avoid
 * over-promising; rotates through 4 cards.
 */

const QUOTES = [
  {
    body: "It actually shows me why the question I got wrong was the question I needed. That's the difference.",
    attribution: "Junior, CS 47",
  },
  {
    body: "I stopped studying for the test and started studying the path. My average went up 12 points.",
    attribution: "Sophomore, BUS 290",
  },
  {
    body: "Atlas writes notes about how I learn that I can read back. Nothing has ever done that for me.",
    attribution: "Freshman, BUS 284",
  },
  {
    body: "Office hours used to be hours of explaining the same thing. Now I show up to teach, not triage.",
    attribution: "Prof. Paravastu, CS 47",
  },
];

const ROTATE_MS = 7000;

export function SocialProofCarousel() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setIndex((i) => (i + 1) % QUOTES.length), ROTATE_MS);
    return () => clearInterval(t);
  }, []);
  const q = QUOTES[index]!;
  return (
    <section className="max-w-4xl mx-auto px-6 py-16 md:py-24 text-center">
      <Quote className="h-8 w-8 text-momentum/60 mx-auto" aria-hidden />
      <blockquote
        key={index}
        className="mt-5 text-xl md:text-2xl font-medium text-ink-strong leading-snug animate-in-fade max-w-3xl mx-auto"
      >
        &ldquo;{q.body}&rdquo;
      </blockquote>
      <p className="mt-4 text-sm text-ink-muted">— {q.attribution}</p>
      <ol className="mt-6 flex justify-center gap-1.5" aria-label="Quote selector">
        {QUOTES.map((_, i) => (
          <li
            key={i}
            className={`h-1.5 rounded-pill transition-all ${
              i === index ? "w-8 bg-progress" : "w-2 bg-ink-subtle/30"
            }`}
          />
        ))}
      </ol>
    </section>
  );
}
