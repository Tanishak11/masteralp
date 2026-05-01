import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { AgentTransparencyGrid } from "@/components/agents/AgentTransparencyGrid";
import { PageHeader } from "@/components/layout/page-header";
import { listAgents } from "@/lib/services/agents/transparency";

/**
 * UX Wave 8 — Authed agent transparency dashboard.
 *
 * Same 14 cards as the public /agents page, but each shows a
 * "last touched your path X ago" derived from LearningEvent +
 * DirectorTick + AgentNudge timestamps. Rough mapping: any event
 * referencing the agent (by type or by source field) counts.
 *
 * Cron-grade signal would be a dedicated AgentInvocation table; for
 * W8 we use proxy lookups against the existing models.
 */

export const metadata: Metadata = {
  title: "The Atlas council",
  description:
    "Every agent that has touched your path, when it last ran, and what it produced.",
};

export default async function StudentAgentsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const studentId = session.user.id;

  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);

  const [ticks, learningEvents] = await Promise.all([
    db.directorTick
      .findMany({
        where: { studentId, createdAt: { gte: since } },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { createdAt: true },
      })
      .catch(() => []),
    db.learningEvent
      .findMany({
        where: { userId: studentId, createdAt: { gte: since } },
        orderBy: { createdAt: "desc" },
        take: 60,
        select: { type: true, createdAt: true },
      })
      .catch(() => []),
  ]);

  const lastTouchedMap: Record<string, string | null> = {};
  // Director ticks → tactician + strategist
  if (ticks[0]) {
    lastTouchedMap.tactician = ticks[0].createdAt.toISOString();
    lastTouchedMap.strategist = ticks[0].createdAt.toISOString();
  }
  // Learning events by type
  for (const ev of learningEvents) {
    const t = String(ev.type);
    const ts = ev.createdAt.toISOString();
    if (t === "RESPONSE_ANSWERED" || t === "ASSESSMENT_SUBMITTED") {
      lastTouchedMap.examiner ??= ts;
    }
    if (t === "TEACH_BACK_SCORED") {
      lastTouchedMap["open-response-grader"] ??= ts;
    }
    if (t === "VERIFIER_FLAGGED") {
      lastTouchedMap.verifier ??= ts;
    }
    if (t === "MISSION_COMPLETED") {
      lastTouchedMap.strategist ??= ts;
    }
    if (t === "MASTERY_UPDATED" || t === "KNOWLEDGE_STATE_UPDATED") {
      lastTouchedMap.diagnostician ??= ts;
      lastTouchedMap.curator ??= ts;
    }
    if (t === "NUDGE_GENERATED" || t === "NUDGE_DELIVERED") {
      lastTouchedMap.coach ??= ts;
    }
    if (t === "EXPLANATION_VIEWED") {
      lastTouchedMap.pedagogue ??= ts;
    }
    if (t === "CLASS_REVIEW_GENERATED") {
      lastTouchedMap["class-strategist"] ??= ts;
    }
  }

  const agents = listAgents();

  return (
    <div className="space-y-8 max-w-6xl">
      <PageHeader
        title="The Atlas council"
        description="Every agent that has touched your path, when it last ran, what it produced."
      />
      <header className="rounded-pebble border border-border bg-card p-6 shadow-depth-2 flex items-start gap-4">
        <AtlasMascot pose="thinking" size={64} animate />
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-ink-muted">
            Last 14 days
          </p>
          <p className="text-sm text-ink leading-relaxed max-w-xl mt-1">
            Recency below is a best-effort signal from your LearningEvent
            stream — the same data the Atlas Mind panel reads. Agents
            that haven&apos;t fired for you yet show no timestamp.
          </p>
        </div>
      </header>
      <AgentTransparencyGrid agents={agents} lastTouchedMap={lastTouchedMap} />
    </div>
  );
}
