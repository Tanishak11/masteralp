import type { Metadata } from "next";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { Smartphone, Watch, ArrowRight } from "lucide-react";

/**
 * UX Wave 8 — Apple Watch / iOS Shortcuts setup landing.
 *
 * Public page that walks a student through wiring the
 * `/api/student/today/widget` endpoint into an iOS Shortcut so their
 * watch face / today widget can pull the next-best-action. We do NOT
 * publish a one-tap install (Shortcuts iCloud links require an Apple
 * developer account); instead we give a 4-step recipe.
 *
 * Android widget instructions cover the manifest `widgets` field +
 * supported launchers.
 */

export const metadata: Metadata = {
  title: "Atlas on your wrist",
  description:
    "Add today's mission and your streak to your Apple Watch or Android home screen.",
};

export default function WidgetShortcutPage() {
  return (
    <div className="min-h-screen bg-surface-canvas">
      <div className="max-w-3xl mx-auto px-4 py-12 space-y-10">
        <header className="rounded-pebble border border-border bg-card p-8 shadow-depth-3 flex flex-col-reverse gap-5 sm:flex-row sm:items-start sm:gap-6">
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-ink-muted">
              Atlas widgets
            </p>
            <h1 className="page-title text-3xl mt-1">
              Today&apos;s mission, on your wrist.
            </h1>
            <p className="mt-3 text-base text-ink leading-relaxed max-w-xl">
              Atlas exposes a tiny endpoint that returns your next-best-action
              + streak + progress percent. Wire it into an iOS Shortcut or an
              Android widget and you&apos;ll see today&apos;s focus without
              opening the app.
            </p>
          </div>
          <AtlasMascot pose="encouraging" size={120} animate />
        </header>

        <section className="rounded-pebble border border-border bg-surface-elevated p-6 shadow-depth-2">
          <div className="flex items-center gap-2 mb-4">
            <Watch className="h-5 w-5 text-momentum-deep" />
            <h2 className="text-lg font-bold text-ink-strong">Apple Watch + iOS</h2>
          </div>
          <ol className="space-y-3 text-sm text-ink leading-relaxed">
            <li>
              <strong>1.</strong> Open the Shortcuts app on iOS and tap{" "}
              <em>Create Shortcut</em>.
            </li>
            <li>
              <strong>2.</strong> Add a <em>Get Contents of URL</em> action and
              point it at{" "}
              <code className="rounded bg-surface-canvas px-1.5 py-0.5 text-[11px] font-mono">
                https://atlas.edu/api/student/today/widget
              </code>
              . Set <em>Method</em> to GET and <em>Authorization</em> to your
              session cookie (Atlas auth flows through the same cookie the web
              app uses).
            </li>
            <li>
              <strong>3.</strong> Pipe the response through a <em>Get
              Dictionary Value</em> action and pull{" "}
              <code className="rounded bg-surface-canvas px-1.5 py-0.5 text-[11px] font-mono">
                action.title
              </code>
              .
            </li>
            <li>
              <strong>4.</strong> Add the Shortcut to your watch face as a
              complication. Atlas will refresh it whenever the watch syncs.
            </li>
          </ol>
        </section>

        <section className="rounded-pebble border border-border bg-surface-elevated p-6 shadow-depth-2">
          <div className="flex items-center gap-2 mb-4">
            <Smartphone className="h-5 w-5 text-progress-deep" />
            <h2 className="text-lg font-bold text-ink-strong">Android</h2>
          </div>
          <p className="text-sm text-ink leading-relaxed">
            Atlas&apos;s PWA manifest declares Today / Inbox / Tutor shortcuts.
            On Android launchers that support widgets via the PWA manifest,
            long-press the Atlas icon on your home screen to add the Today
            mission. (Some launchers require Chrome 116+ and the experimental
            <em> widgets </em> flag.)
          </p>
        </section>

        <section className="rounded-pebble border border-border bg-surface-warm/40 p-6">
          <h3 className="text-sm font-bold text-ink-strong">Endpoint reference</h3>
          <pre className="mt-2 rounded-tile border border-border bg-surface-canvas p-3 text-[11px] font-mono text-ink leading-snug overflow-x-auto">{`GET /api/student/today/widget
{
  "action":   { "title": string, "minutes": number, "href": string },
  "streak":   { "days": number },
  "progress": { "mastered": number, "total": number, "pct": number }
}`}</pre>
          <a
            href="/api/student/today/widget"
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-momentum-deep hover:underline"
          >
            View the live JSON <ArrowRight className="h-3 w-3" />
          </a>
        </section>
      </div>
    </div>
  );
}
