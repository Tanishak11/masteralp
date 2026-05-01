/**
 * Phase 19 — /student/peer/sessions/[sessionId]
 *
 * Server-renders the chat shell + initial transcript. The PeerChat
 * client component takes over with SSE for live updates.
 *
 * Auth: must be a participant in the session.
 */

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { notFound, redirect } from "next/navigation";
import { PeerChat } from "@/components/features/peer/PeerChat";
import type { TranscriptMessage } from "@/lib/types/peer";

export const dynamic = "force-dynamic";

export default async function PeerSessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { sessionId } = await params;
  const dbSession = await db.peerSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      kind: true,
      status: true,
      participantIds: true,
      conceptId: true,
      transcript: true,
      teachBackScores: true,
      concept: { select: { name: true } },
    },
  });
  if (!dbSession) notFound();
  if (!dbSession.participantIds.includes(session.user.id)) notFound();

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">
          {dbSession.kind === "SYNTHETIC" ? "Synthetic peer" : "Study buddy"}
        </h1>
        {dbSession.concept ? (
          <p className="text-sm text-muted-foreground mt-1">
            Focus: {dbSession.concept.name}
          </p>
        ) : null}
      </div>

      <PeerChat
        sessionId={dbSession.id}
        kind={dbSession.kind}
        initialStatus={dbSession.status}
        meId={session.user.id}
        initialParticipantIds={dbSession.participantIds}
        initialTranscript={
          (dbSession.transcript as unknown as TranscriptMessage[]) ?? []
        }
      />
    </div>
  );
}
