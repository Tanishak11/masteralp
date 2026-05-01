import { redirect } from "next/navigation";
import { Inbox as InboxIcon } from "lucide-react";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { EmptyState } from "@/components/layout/empty-state";
import { InboxStack, type InboxItem } from "@/components/features/inbox/InboxStack";

export const dynamic = "force-dynamic";

/**
 * UX Wave 2 — full Inbox surface.
 *
 * Renders Atlas Pings (Phase 6 nudges) as a §19.11 time-grouped stack:
 * Today / Yesterday / Earlier this week. Each card carries a snooze menu
 * + per-payload primary action. Active interventions still surface
 * inline above the nudge list (legacy behavior; the §19.11 spec lets
 * Atlas drive both streams from the same surface).
 */
export default async function StudentInboxPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const [interventions, nudges] = await Promise.all([
    db.intervention.findMany({
      where: { studentId: session.user.id, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        id: true,
        type: true,
        title: true,
        message: true,
        createdAt: true,
        course: { select: { code: true, title: true } },
      },
    }),
    safeNudges(session.user.id),
  ]);

  const total = interventions.length + nudges.length;

  return (
    <div className="space-y-6">
      <header>
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
          Inbox
        </p>
        <h1 className="page-title">Atlas Pings + reminders</h1>
        <p className="mt-1 text-sm text-ink-muted max-w-2xl">
          Time-grouped reminders Atlas thinks are worth your attention.
          Snooze, dismiss, or mark done — the pattern alerts shrink as you
          act on them.
        </p>
      </header>

      {total === 0 ? (
        <EmptyState
          mascot="waving"
          title="Inbox zero ✨"
          description="No active interventions or nudges. Atlas will ping you when something needs attention."
          bordered
        />
      ) : (
        <div className="space-y-7">
          {interventions.length > 0 && (
            <section aria-labelledby="bucket-interventions">
              <p
                id="bucket-interventions"
                className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted mb-3"
              >
                From your professor
                <span className="ml-2 font-mono text-ink-subtle">
                  {interventions.length}
                </span>
              </p>
              <ul className="space-y-3">
                {interventions.map((iv) => (
                  <li
                    key={iv.id}
                    className="flex items-start gap-4 rounded-card border border-border bg-card p-4 shadow-depth-1"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill bg-thinking-soft text-thinking">
                      <InboxIcon className="h-4 w-4" strokeWidth={2} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
                        {iv.type} · {iv.course?.code ?? "—"}
                      </p>
                      <p className="mt-1 text-base font-bold tracking-tight text-ink-strong">
                        {iv.title}
                      </p>
                      {iv.message && (
                        <p className="mt-1 text-sm leading-snug text-ink line-clamp-3">
                          {iv.message}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {nudges.length > 0 && <InboxStack items={nudges} />}
        </div>
      )}
    </div>
  );
}

async function safeNudges(studentId: string): Promise<InboxItem[]> {
  try {
    const dbAny = db as unknown as {
      atlasNudge?: {
        findMany: (args: unknown) => Promise<
          Array<{
            id: string;
            kind: string;
            urgency: string;
            payload: unknown;
            scheduledAt: Date;
            course?: { code: string | null } | null;
            courseId?: string | null;
          }>
        >;
      };
    };
    if (!dbAny.atlasNudge) return [];
    const rows = await dbAny.atlasNudge.findMany({
      where: { studentId, dismissedAt: null, scheduledAt: { lte: new Date() } },
      orderBy: { scheduledAt: "desc" },
      take: 50,
      select: {
        id: true,
        kind: true,
        urgency: true,
        payload: true,
        scheduledAt: true,
        course: { select: { code: true } },
      },
    });
    return (rows ?? []).map((r) => ({
      id: r.id,
      kind: r.kind,
      urgency: ((r.urgency as "LOW" | "MEDIUM" | "HIGH") ?? "LOW") as "LOW" | "MEDIUM" | "HIGH",
      payload:
        r.payload && typeof r.payload === "object"
          ? (r.payload as Record<string, unknown>)
          : {},
      scheduledAt: r.scheduledAt,
      courseCode: r.course?.code ?? null,
    }));
  } catch {
    return [];
  }
}
