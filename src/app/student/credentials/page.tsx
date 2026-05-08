/**
 * UX Wave 5 — student-facing credentials surface.
 *
 * Three sections:
 *   1. Warm header with mascot + portfolio CTA
 *   2. Set-your-handle inline (when null)
 *   3. Eligible-to-claim row (when any) + earned credentials grid
 *
 * Uses the new CredentialCardV2 with Verify / LinkedIn / PDF / W3C VC
 * exports.
 */

import Link from "next/link";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { ExternalLink, Award, Sparkles } from "lucide-react";
import { CredentialCardV2 } from "@/components/features/credentials/CredentialCardV2";
import { ClaimCredentialButton } from "@/components/features/credentials/ClaimCredentialButton";
import { HandleEditor } from "@/components/features/credentials/HandleEditor";
import { checkEligibility } from "@/lib/services/credentials/issuer";
import type { CredentialEvidence, CredentialLevel } from "@/lib/types/credentials";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/layout/empty-state";

export const dynamic = "force-dynamic";

export default async function StudentCredentialsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const [issued, universalStates, me] = await Promise.all([
    db.masteryCredential.findMany({
      where: { studentId: session.user.id },
      orderBy: { issuedAt: "desc" },
      select: {
        id: true,
        level: true,
        issuedAt: true,
        revokedAt: true,
        evidence: true,
        professorId: true,
        universalConcept: { select: { id: true, name: true } },
        _count: { select: { verificationLogs: true } },
      },
    }),
    db.universalKnowledgeState.findMany({
      where: { studentId: session.user.id, pKnown: { gte: 0.85 } },
      orderBy: { pKnown: "desc" },
      take: 50,
      select: { universalConcept: { select: { id: true, name: true } } },
    }),
    db.user.findUnique({
      where: { id: session.user.id },
      select: { handle: true },
    }),
  ]);

  const issuedIds = new Set(issued.map((c) => c.universalConcept.id));
  const eligibilityChecks = await Promise.all(
    universalStates
      .filter((s) => !issuedIds.has(s.universalConcept.id))
      .map(async (s) => ({
        universalConcept: s.universalConcept,
        result: await checkEligibility({
          studentId: session.user.id,
          universalConceptId: s.universalConcept.id,
        }),
      })),
  );
  const claimableConcepts = eligibilityChecks.filter((e) => e.result.eligible);

  // Lazy-resolve professor names for issued credentials.
  const professorIds = Array.from(
    new Set(
      issued
        .map((c) => c.professorId)
        .filter((id): id is string => typeof id === "string"),
    ),
  );
  const professors =
    professorIds.length > 0
      ? await db.user.findMany({
          where: { id: { in: professorIds } },
          select: { id: true, name: true },
        })
      : [];
  const profById = new Map(professors.map((p) => [p.id, p.name]));

  return (
    <div className="space-y-6">
      <header className="rounded-pebble border border-border bg-card p-6 shadow-depth-2 flex flex-col-reverse gap-4 sm:flex-row sm:items-start sm:gap-5">
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Your credentials
          </p>
          <h1 className="page-title">Mastery you can prove</h1>
          <p className="mt-1 text-sm text-ink-muted max-w-2xl">
            Atlas signs every mastery credential with EdDSA-2022 (ed25519)
            and anchors it to a Merkle root of your evidence. Share the
            verification URL — anyone can prove the credential without
            calling us.
          </p>
          {me?.handle ? (
            <p className="mt-3 text-xs">
              <Link
                href={`/u/${me.handle}`}
                target="_blank"
                className="inline-flex items-center gap-1 text-thinking font-semibold hover:underline"
              >
                <ExternalLink className="h-3 w-3" />
                Public portfolio · /u/{me.handle}
              </Link>
            </p>
          ) : null}
          <div className="mt-3 flex items-center gap-2 flex-wrap">
            <Badge
              variant="outline"
              className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-summit/30 bg-summit-soft text-summit"
            >
              <Award className="h-3 w-3 mr-1" />
              {issued.length} earned
            </Badge>
            {claimableConcepts.length > 0 && (
              <Badge
                variant="outline"
                className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-progress/30 bg-progress-soft text-progress-deep"
              >
                <Sparkles className="h-3 w-3 mr-1" />
                {claimableConcepts.length} ready to claim
              </Badge>
            )}
          </div>
        </div>
        <AtlasMascot
          pose="summit-flag"
          size={88}
          accessory="graduation-cap"
          animate
        />
      </header>

      {!me?.handle && (
        <section className="rounded-pebble border-2 border-momentum/30 bg-momentum-soft p-5 space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-momentum-deep flex items-center gap-1.5">
            <Sparkles className="h-3 w-3" />
            Claim your handle
          </p>
          <h2 className="text-lg font-bold tracking-tight text-ink-strong">
            Pick a public handle so employers can find you
          </h2>
          <p className="text-sm text-ink leading-relaxed">
            Your portfolio at <code className="font-mono">atlas.edu/u/&lt;handle&gt;</code>{" "}
            is the link you put on a résumé. Lowercase letters, numbers,
            and hyphens — between 3 and 30 characters.
          </p>
          <HandleEditor initialHandle={null} />
        </section>
      )}

      {claimableConcepts.length > 0 && (
        <section className="space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Eligible to claim ({claimableConcepts.length})
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {claimableConcepts.map((e) => (
              <article
                key={e.universalConcept.id}
                className="rounded-card border-2 border-progress/30 bg-progress-soft p-4 shadow-depth-1 space-y-2"
              >
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-progress-deep">
                  <Sparkles className="h-3 w-3" />
                  Mastered · pKnown {((e.result.pKnown ?? 0) * 100).toFixed(0)}%
                </div>
                <p className="text-base font-bold tracking-tight text-ink-strong">
                  {e.universalConcept.name}
                </p>
                <p className="text-[11px] text-progress-deep/80">
                  Level {e.result.level} · ready to mint
                </p>
                <ClaimCredentialButton
                  universalConceptId={e.universalConcept.id}
                  universalConceptName={e.universalConcept.name}
                />
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
          Earned ({issued.length})
        </p>
        {issued.length === 0 ? (
          <EmptyState
            mascot="climbing"
            title="No credentials yet"
            description="Master a universal concept (pKnown ≥ 85%) and Atlas will surface it as eligible to claim above."
            bordered
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {issued.map((c) => (
              <CredentialCardV2
                key={c.id}
                credentialId={c.id}
                level={c.level as CredentialLevel}
                universalConceptName={c.universalConcept.name}
                issuedAt={c.issuedAt.toISOString()}
                evidence={c.evidence as unknown as CredentialEvidence}
                verificationCount={c._count.verificationLogs}
                isOwner
                professorName={
                  c.professorId ? profById.get(c.professorId) ?? null : null
                }
              />
            ))}
          </div>
        )}
      </section>

      {me?.handle && (
        <section className="rounded-card border border-border bg-card p-4 shadow-depth-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted mb-2">
            Handle
          </p>
          <HandleEditor initialHandle={me?.handle ?? null} />
        </section>
      )}
    </div>
  );
}
