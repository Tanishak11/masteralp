import { Brain, Mountain, ShieldCheck } from "lucide-react";

/**
 * UX Wave 8 — Three-pillar value prop.
 *
 * The marketing-side condensation of why Atlas is different. Each
 * pillar maps to a concrete W1–W7 surface so a curious visitor can
 * follow the link to see it themselves.
 */
const PILLARS = [
  {
    icon: Brain,
    title: "A council, not a chatbot",
    body:
      "Fourteen specialized agents collaborate on every decision Atlas makes. You can see why each choice happened — the Strategist plans, the Examiner picks, the Verifier checks.",
    cta: { label: "Meet the council", href: "/agents" },
  },
  {
    icon: Mountain,
    title: "Mastery you can see",
    body:
      "A 3D mountain visualizes every concept you've touched. Lit lanterns are concepts you're learning; gold flags are mastered. The path is yours, not a generic syllabus.",
    cta: { label: "See the mountain", href: "/demo" },
  },
  {
    icon: ShieldCheck,
    title: "Verifiable credentials",
    body:
      "Every credential ships with an ed25519 signature anyone can verify. No screenshots, no LinkedIn copy-paste fakes. Your work proves itself.",
    cta: { label: "Verify a credential", href: "/verify" },
  },
];

export function ThreePillars() {
  return (
    <section className="max-w-7xl mx-auto px-6 py-16 md:py-24">
      <div className="text-center max-w-2xl mx-auto mb-12">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          What makes Atlas different
        </p>
        <h2 className="mt-2 text-3xl md:text-4xl font-bold tracking-tight text-ink-strong">
          Built so the AI helps you learn, not the other way around.
        </h2>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {PILLARS.map(({ icon: Icon, title, body, cta }) => (
          <div
            key={title}
            className="rounded-pebble border border-border bg-surface-elevated p-6 shadow-depth-2 hover:shadow-depth-3 transition-shadow"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-tile bg-progress-soft text-progress-deep">
              <Icon className="h-5 w-5" />
            </span>
            <h3 className="mt-4 text-lg font-bold text-ink-strong">{title}</h3>
            <p className="mt-2 text-sm text-ink leading-relaxed">{body}</p>
            <a
              href={cta.href}
              className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-momentum-deep hover:underline"
            >
              {cta.label} →
            </a>
          </div>
        ))}
      </div>
    </section>
  );
}
