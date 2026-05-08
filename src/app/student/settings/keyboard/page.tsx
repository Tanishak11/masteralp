import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { KEYBOARD_SHORTCUTS } from "@/lib/help/docs-content";

/**
 * UX Wave 6 — Keyboard shortcuts reference.
 *
 * Read-only list grouped by scope. Mirrors what the help sheet
 * surfaces; settings provides the printable / always-visible view.
 */
export default function KeyboardSettings() {
  const groups = ["global", "session", "tutor", "path"] as const;
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle className="font-medium">Keyboard shortcuts</CardTitle>
          <CardDescription>
            Global shortcuts work anywhere. Scoped shortcuts work inside their
            named surface.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {groups.map((group) => {
            const items = KEYBOARD_SHORTCUTS.filter((s) => s.scope === group);
            if (items.length === 0) return null;
            return (
              <section key={group}>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-2">
                  {group}
                </h3>
                <div className="space-y-1.5">
                  {items.map((s) => (
                    <div
                      key={`${group}-${s.combo}`}
                      className="flex items-center justify-between rounded-tile border border-border bg-surface-canvas px-3 py-2"
                    >
                      <span className="text-sm">{s.description}</span>
                      <kbd className="rounded-md border border-border bg-surface-elevated px-2 py-0.5 text-[11px] font-mono font-semibold">
                        {s.combo}
                      </kbd>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
