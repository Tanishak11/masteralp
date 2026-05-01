import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { AtlasMascot, type MascotPose } from "@/components/mascot/AtlasMascot";
import { StreamingText } from "@/components/streaming/StreamingText";
import { TodayHeroSkeleton } from "@/components/skeleton/TodayHeroSkeleton";
import { Badge } from "@/components/ui/badge";

/**
 * UX Wave 1 — internal design-system documentation.
 *
 * Live preview of every Duolingo-warm token, the mascot pose set, the
 * streaming primitive, the skeleton kit, and the new shadow + radius
 * scales. Gated to MASTERALP_STAFF so pilot users don't stumble in.
 */

export const dynamic = "force-dynamic";

const POSES: MascotPose[] = [
  "thinking",
  "celebrating",
  "encouraging",
  "focused",
  "lost",
  "climbing",
  "summit-flag",
  "waving",
];

const SURFACE_TOKENS = [
  { name: "--surface-canvas", className: "surface-canvas border" },
  { name: "--surface-elevated", className: "surface-elevated border" },
  { name: "--surface-warm", className: "surface-warm border" },
  { name: "--surface-glass", className: "surface-glass border" },
];

const ACCENT_TOKENS = [
  { name: "--accent-progress", style: "background: var(--accent-progress)" },
  { name: "--accent-progress-deep", style: "background: var(--accent-progress-deep)" },
  { name: "--accent-progress-soft", style: "background: var(--accent-progress-soft)" },
  { name: "--accent-momentum", style: "background: var(--accent-momentum)" },
  { name: "--accent-momentum-deep", style: "background: var(--accent-momentum-deep)" },
  { name: "--accent-momentum-soft", style: "background: var(--accent-momentum-soft)" },
  { name: "--accent-thinking", style: "background: var(--accent-thinking)" },
  { name: "--accent-thinking-soft", style: "background: var(--accent-thinking-soft)" },
  { name: "--accent-summit", style: "background: var(--accent-summit)" },
  { name: "--accent-summit-soft", style: "background: var(--accent-summit-soft)" },
  { name: "--accent-spark", style: "background: var(--accent-spark)" },
];

const RADIUS_TOKENS = [
  { name: "--radius-pill", className: "rounded-pill" },
  { name: "--radius-card", className: "rounded-card" },
  { name: "--radius-sheet", className: "rounded-sheet" },
  { name: "--radius-tile", className: "rounded-tile" },
  { name: "--radius-pebble", className: "rounded-pebble" },
];

const SHADOW_TOKENS = [
  { name: "--depth-1", className: "shadow-depth-1" },
  { name: "--depth-2", className: "shadow-depth-2" },
  { name: "--depth-3", className: "shadow-depth-3" },
  { name: "--depth-floating", className: "shadow-depth-floating" },
];

export default async function DesignSystemPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "MASTERALP_STAFF") redirect("/student/dashboard");

  return (
    <div className="mx-auto max-w-6xl px-6 py-10 space-y-12">
      <header className="space-y-3">
        <Badge variant="outline" className="rounded-pill text-[10px] font-bold uppercase tracking-widest">
          UX Wave 1 · Internal
        </Badge>
        <h1 className="page-title">Atlas design system</h1>
        <p className="text-base text-ink-muted max-w-2xl">
          Every Duolingo-warm token, mascot pose, streaming primitive, and
          skeleton in one place. Copy a token name, drop it into a class.
        </p>
      </header>

      <Section title="Mascot poses" subtitle="Eight procedural-SVG poses + three accessories">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
          {POSES.map((pose) => (
            <article
              key={pose}
              className="rounded-card border border-border bg-card p-5 text-center shadow-depth-1"
            >
              <AtlasMascot pose={pose} size={88} animate />
              <p className="mt-3 text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                {pose}
              </p>
            </article>
          ))}
        </div>
      </Section>

      <Section title="Streaming primitive" subtitle="Token-by-token render with soft caret">
        <div className="rounded-card border border-border bg-card p-6 shadow-depth-1 max-w-2xl">
          <StreamingText
            text="Atlas paused — let's review the prereq for 4 minutes, then come back to merge sort. We left off shaky on the recurrence relation."
            cps={32}
          />
        </div>
      </Section>

      <Section title="Skeleton kit" subtitle="Warm shimmer over masteralp-shimmer">
        <TodayHeroSkeleton />
      </Section>

      <Section title="Surface tones">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {SURFACE_TOKENS.map((s) => (
            <div key={s.name} className={`${s.className} h-24 rounded-card flex items-end p-3`}>
              <code className="text-[11px] font-mono text-ink-muted">{s.name}</code>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Accent palette">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {ACCENT_TOKENS.map((a) => (
            <div key={a.name} className="rounded-card border border-border overflow-hidden">
              <div className="h-16" style={{ background: `var(${a.name})` }} />
              <p className="px-3 py-2 text-[11px] font-mono text-ink-muted bg-card">{a.name}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Radii">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {RADIUS_TOKENS.map((r) => (
            <div key={r.name} className={`${r.className} bg-progress-soft border border-progress/30 h-20 flex items-end p-3`}>
              <code className="text-[10px] font-mono text-progress-deep">{r.name}</code>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Depth">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {SHADOW_TOKENS.map((d) => (
            <div key={d.name} className={`${d.className} rounded-card bg-card border border-border h-24 flex items-end p-3`}>
              <code className="text-[11px] font-mono text-ink-muted">{d.name}</code>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Type scale">
        <div className="space-y-3 max-w-3xl">
          <p className="display-1 text-[3.4rem] leading-tight font-bold tracking-tight">Display 1 · 54/62</p>
          <p className="text-4xl font-bold tracking-tight">Display 2 · 38/46</p>
          <p className="text-2xl font-bold tracking-tight">Title · 26/34</p>
          <p className="text-lg font-semibold">Heading · 19/26</p>
          <p className="text-[15px]">Body · 15/22 — soft warm Geist for paragraphs and CTAs.</p>
          <p className="font-mono text-sm">body-mono · Geist Mono</p>
          <p className="text-[13px] uppercase tracking-widest font-semibold text-ink-muted">caption · 13/18</p>
          <p className="text-[11px] uppercase tracking-[0.05em] font-bold text-ink-subtle">micro · 11/16</p>
        </div>
      </Section>

      <Section title="Motion easings">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <MotionCard label="snap" cls="ease-snap" />
          <MotionCard label="ease" cls="duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]" />
          <MotionCard label="spring" cls="ease-spring" />
        </div>
      </Section>
    </div>
  );
}

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-bold tracking-tight">{title}</h2>
        {subtitle && <p className="text-sm text-ink-muted mt-1">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

function MotionCard({ label, cls }: { label: string; cls: string }) {
  return (
    <div className="rounded-card border border-border bg-card p-5 shadow-depth-1">
      <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted mb-3">{label}</p>
      <div className={`h-10 rounded-pill bg-momentum w-1/3 transition-all duration-700 hover:w-full ${cls}`} />
      <p className="text-xs text-ink-muted mt-2">Hover to play</p>
    </div>
  );
}
