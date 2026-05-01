/**
 * Phase 16 — GET /api/student/credentials
 *
 * Returns the calling user's issued credentials, ordered most-recent
 * first. Used by /student/credentials.
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import type { CredentialEvidence, CredentialLevel } from "@/lib/types/credentials";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rows = await db.masteryCredential.findMany({
    where: { studentId: session.user.id },
    orderBy: { issuedAt: "desc" },
    select: {
      id: true,
      level: true,
      issuedAt: true,
      revokedAt: true,
      revocationReason: true,
      universalConcept: { select: { id: true, name: true, slug: true } },
      evidence: true,
      _count: { select: { verificationLogs: true } },
    },
  });

  return NextResponse.json({
    credentials: rows.map((r) => {
      const ev = r.evidence as unknown as CredentialEvidence;
      return {
        id: r.id,
        level: r.level as CredentialLevel,
        issuedAt: r.issuedAt.toISOString(),
        revoked: r.revokedAt !== null,
        revocationReason: r.revocationReason,
        universalConcept: r.universalConcept,
        evidence: ev,
        verificationCount: r._count.verificationLogs,
      };
    }),
  });
}
