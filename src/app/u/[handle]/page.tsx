/**
 * UX Wave 5 — public portfolio at /u/[handle].
 *
 * Renders a student's verifiable credentials grid with seal, level, and
 * the W5 export action set. Reachable without auth — this is the URL
 * students share with employers / admissions / WES.
 */

import { db } from "@/lib/db";
import { notFound } from "next/navigation";
import { Award, Sparkles, Shield } from "lucide-react";
import type { CredentialEvidence, CredentialLevel } from "@/lib/types/credentials";
import { CredentialCardV2 } from "@/components/features/credentials/CredentialCardV2";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { Badge } from "@/components/ui/badge";
import {
  computePersonalAccent,
  accentGradient,
} from "@/lib/services/branding/personal-accent";

export const dynamic = "force-dynamic";

export default async function PortfolioPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  const normalized = handle.toLowerCase();

  const user = await db.user.findFirst({
    where: { handle: normalized, deletedAt: null },
    select: {
      id: true,
      name: true,
      handle: true,
      university: { select: { name: true } },
      preferences: true,
      credentialsEarned: {
        where: { revokedAt: null },
        orderBy: [{ level: "desc" }, { issuedAt: "desc" }],
        select: {
          id: true,
          level: true,
          issuedAt: true,
          evidence: true,
          professorId: true,
          universalConcept: { select: { id: true, name: true, slug: true } },
          _count: { select: { verificationLogs: true } },
        },
      },
    },
  });
  if (!user) notFound();

  const bio =
    user.preferences && typeof user.preferences === "object"
      ? ((user.preferences as { bio?: string }).bio ?? null)
      : null;

  const professorIds = Array.from(
    new Set(
      user.credentialsEarned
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

  const accent = computePersonalAccent(user.id);

  return (
    <div className="min-h-screen bg-surface-canvas">
      <div className="mx-auto max-w-5xl px-4 py-12 space-y-8">
        <header
          className="rounded-pebble border border-border bg-card p-8 shadow-depth-3 flex flex-col-reverse gap-5 sm:flex-row sm:items-start sm:gap-6"
          style={{
            background: accentGradient(accent),
          }}
        >
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
              Atlas portfolio · /u/{user.handle}
            </p>
            <h1 className="page-title text-4xl mt-1">{user.name}</h1>
            {user.university?.name && (
              <p className="text-sm text-ink-muted mt-1">{user.university.name}</p>
            )}
            {bio && <p className="mt-4 text-base text-ink leading-relaxed max-w-2xl">{bio}</p>}
            <div className="mt-5 flex items-center gap-3 flex-wrap">
              <Badge
                variant="outline"
                className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-summit/30 bg-summit-soft text-summit"
              >
                <Award className="h-3 w-3 mr-1" />
                {user.credentialsEarned.length} credential
                {user.credentialsEarned.length === 1 ? "" : "s"}
              </Badge>
              <Badge
                variant="outline"
                className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-progress/30 bg-progress-soft text-progress-deep"
              >
                <Shield className="h-3 w-3 mr-1" />
                Verifiable
              </Badge>
            </div>
          </div>
          <AtlasMascot
            pose="summit-flag"
            size={120}
            accessory="graduation-cap"
            animate
          />
        </header>

        <section className="space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Verified mastery credentials ({user.credentialsEarned.length})
          </p>
          {user.credentialsEarned.length === 0 ? (
            <div className="rounded-pebble border border-dashed border-border bg-card p-10 text-center">
              <AtlasMascot pose="climbing" size={88} />
              <p className="mt-4 text-base font-bold text-ink-strong">
                {user.name} hasn't earned credentials yet
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                Credentials appear here automatically as Atlas verifies
                each universal-skill mastery threshold.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {user.credentialsEarned.map((c) => (
                <CredentialCardV2
                  key={c.id}
                  credentialId={c.id}
                  level={c.level as CredentialLevel}
                  universalConceptName={c.universalConcept.name}
                  issuedAt={c.issuedAt.toISOString()}
                  evidence={c.evidence as unknown as CredentialEvidence}
                  verificationCount={c._count.verificationLogs}
                  professorName={c.professorId ? profById.get(c.professorId) ?? null : null}
                />
              ))}
            </div>
          )}
        </section>

        <footer className="rounded-card border border-border bg-card p-5 text-xs text-ink-muted leading-relaxed flex items-start gap-2">
          <Sparkles className="h-3 w-3 mt-0.5 shrink-0 text-thinking" />
          <p>
            Issued by Atlas Education. Public verifier registry:{" "}
            <a
              href="/.well-known/atlas-credentials.json"
              className="text-thinking font-semibold hover:underline"
            >
              atlas-credentials.json
            </a>
            . Each credential card opens a sheet with Verify, Export
            LinkedIn, Export PDF, and Export W3C VC actions.
          </p>
        </footer>
      </div>
    </div>
  );
}

// UX Wave 8 — userAccent extracted into shared service.
// See src/lib/services/branding/personal-accent.ts.
