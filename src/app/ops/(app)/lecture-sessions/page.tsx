import { format, formatDistanceToNow } from "date-fns";
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  XCircle,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Phase 14 — /ops/lecture-sessions.
 *
 * Last 50 sessions across all courses. Whisper accept rate (target
 * ≥30%) and pulse response rate are the two health KPIs.
 */
export default async function OpsLectureSessionsPage() {
  const [sessions, last7dCount, whisperStats, pulseStats] = await Promise.all([
    db.lectureSession.findMany({
      orderBy: { startedAt: "desc" },
      take: 50,
      select: {
        id: true,
        courseId: true,
        startedAt: true,
        endedAt: true,
        postLessonsQueued: true,
        course: { select: { code: true, title: true } },
        _count: {
          select: { chunks: true, whisperCards: true, pulses: true },
        },
      },
    }),
    db.lectureSession.count({
      where: { startedAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
    }),
    db.lectureWhisperCard.groupBy({
      by: ["accepted"],
      _count: true,
      where: {
        ts: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
    }),
    db.lecturePulse.count({
      where: { ts: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
    }),
  ]);

  const accepted = whisperStats.find((r) => r.accepted === true)?._count ?? 0;
  const dismissed = whisperStats.find((r) => r.accepted === false)?._count ?? 0;
  const noAction = whisperStats.find((r) => r.accepted === null)?._count ?? 0;
  const totalCards = accepted + dismissed + noAction;
  const acceptRate = totalCards > 0 ? (accepted / totalCards) * 100 : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lecture Sessions"
        description="Phase 14 — Live Lecture Copilot health + recent sessions."
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard
          label="Sessions (last 7d)"
          value={last7dCount.toString()}
          icon={Activity}
        />
        <StatCard
          label="Whisper accept rate"
          value={`${acceptRate.toFixed(0)}%`}
          icon={CheckCircle2}
        />
        <StatCard
          label="Pulse responses (7d)"
          value={pulseStats.toString()}
          icon={ClipboardList}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Recent sessions (last 50)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {sessions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No lecture sessions yet. Once a professor clicks Start on
              /lecture/live and Zoom transcripts flow, sessions appear here.
            </p>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                className="flex items-center gap-3 text-xs px-2 py-1.5 rounded hover:bg-muted/50"
              >
                <Badge variant="outline" className="text-[10px]">
                  {s.course.code}
                </Badge>
                <span className="font-medium truncate flex-1 min-w-0">
                  {s.course.title}
                </span>
                <span className="text-muted-foreground tabular-nums w-16">
                  {s._count.chunks} chunks
                </span>
                <span className="text-muted-foreground tabular-nums w-20">
                  {s._count.whisperCards} whispers
                </span>
                <span className="text-muted-foreground tabular-nums w-20">
                  {s._count.pulses} pulses
                </span>
                {s.endedAt ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 w-20">
                    <CheckCircle2 className="h-3 w-3" /> ended
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 w-20">
                    <XCircle className="h-3 w-3" /> live
                  </span>
                )}
                <span
                  className="text-muted-foreground shrink-0"
                  title={format(s.startedAt, "PPpp")}
                >
                  {formatDistanceToNow(s.startedAt, { addSuffix: true })}
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
