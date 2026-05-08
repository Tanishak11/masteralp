/**
 * UX Wave 5 — /student/peer entry surface, polished.
 *
 * Warm header with mascot + the synthetic-peer intro card next to the
 * existing KindPicker (which renders the SYNTHETIC + REAL pairing
 * actions). Atlas referees + grades both teach-backs in REAL sessions.
 */

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { Users2, Sparkles } from "lucide-react";
import { KindPicker } from "@/components/features/peer/KindPicker";
import { SyntheticPeerIntroCard } from "@/components/features/peer/SyntheticPeerIntroCard";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/layout/empty-state";

export const dynamic = "force-dynamic";

export default async function StudentPeerPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const enrollments = await db.enrollment.findMany({
    where: { studentId: session.user.id, status: "APPROVED" },
    select: {
      course: {
        select: {
          id: true,
          code: true,
          title: true,
          concepts: {
            select: { id: true, name: true },
            orderBy: { sortOrder: "asc" },
            take: 200,
          },
        },
      },
    },
    take: 50,
  });

  const courses = enrollments
    .map((e) => e.course)
    .filter((c): c is NonNullable<typeof c> => c !== null);

  return (
    <div className="space-y-6">
      <header className="rounded-pebble border border-border bg-card p-6 shadow-depth-2 flex flex-col-reverse gap-5 sm:flex-row sm:items-start sm:gap-5">
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Study buddy
          </p>
          <h1 className="page-title">Lower the activation energy</h1>
          <p className="mt-1 text-sm text-ink-muted max-w-2xl">
            Practice with a synthetic peer who asks the questions you're
            too proud to ask, or pair up with another student in your
            course for a 15-min teach-back. Atlas referees and grades
            both teach-backs.
          </p>
          <div className="mt-3 flex items-center gap-2 flex-wrap">
            <Badge
              variant="outline"
              className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-thinking/30 bg-thinking-soft text-thinking"
            >
              <Sparkles className="h-3 w-3 mr-1" />
              Synthetic peer · always-on
            </Badge>
            <Badge
              variant="outline"
              className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-progress/30 bg-progress-soft text-progress-deep"
            >
              <Users2 className="h-3 w-3 mr-1" />
              Real peer · anonymous matching
            </Badge>
          </div>
        </div>
        <AtlasMascot pose="encouraging" size={88} accessory="pointer" animate />
      </header>

      <SyntheticPeerIntroCard />

      {courses.length === 0 ? (
        <EmptyState
          mascot="lost"
          title="Join a course first"
          description="Peer matching is course-scoped — Atlas pairs you with classmates studying the same concept."
          bordered
          action={{ label: "Join a course", href: "/student/join" }}
        />
      ) : (
        <KindPicker
          courses={courses.map((c) => ({
            id: c.id,
            label: `${c.code} · ${c.title}`,
            concepts: c.concepts,
          }))}
        />
      )}
    </div>
  );
}
