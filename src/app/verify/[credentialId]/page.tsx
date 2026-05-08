import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { format } from "date-fns";
import {
  Award,
  ShieldCheck,
  ShieldAlert,
  ExternalLink,
  Calendar,
  Sparkles,
  Star,
} from "lucide-react";
import {
  verifyCredentialSignature,
} from "@/lib/services/credentials/signer";
import type { CredentialEvidence } from "@/lib/types/credentials";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * UX Wave 5 — public verification page at /verify/[credentialId].
 *
 * Anyone with the URL (an employer, a registrar, an admissions team)
 * can verify the credential's cryptographic signature. The page calls
 * `verifyCredentialSignature` from the Phase 16 jose ed25519 signer
 * and reports pass / fail / revoked with the verification details.
 */
export default async function VerifyPage({
  params,
}: {
  params: Promise<{ credentialId: string }>;
}) {
  const { credentialId } = await params;
  const credential = await db.masteryCredential.findUnique({
    where: { id: credentialId },
    select: {
      id: true,
      level: true,
      issuedAt: true,
      revokedAt: true,
      revocationReason: true,
      evidence: true,
      evidenceMerkleRoot: true,
      algorithmicSignature: true,
      signingKeyId: true,
      universalConcept: { select: { name: true, slug: true } },
      student: {
        select: { name: true, handle: true, university: { select: { name: true } } },
      },
      _count: { select: { verificationLogs: true } },
    },
  });
  if (!credential) notFound();

  const evidence = credential.evidence as unknown as CredentialEvidence;

  let signatureValid = false;
  let verifyError: string | null = null;
  try {
    const result = await verifyCredentialSignature({
      evidence: credential.evidence as never,
      storedMerkleRoot: credential.evidenceMerkleRoot,
      signature: credential.algorithmicSignature,
      signingKeyId: credential.signingKeyId,
    });
    signatureValid = result.valid;
    if (!result.valid) verifyError = result.reason ?? "signature mismatch";
  } catch (err) {
    verifyError = err instanceof Error ? err.message : String(err);
  }

  // Best-effort verification log.
  try {
    const dbAny = db as unknown as {
      credentialVerificationLog?: {
        create: (args: unknown) => Promise<unknown>;
      };
    };
    if (dbAny.credentialVerificationLog) {
      await dbAny.credentialVerificationLog.create({
        data: { credentialId: credential.id },
      });
    }
  } catch { /* ignore */ }

  const isRevoked = credential.revokedAt !== null;
  const status: "valid" | "revoked" | "invalid" =
    isRevoked ? "revoked" : signatureValid ? "valid" : "invalid";

  return (
    <div className="min-h-screen bg-surface-canvas">
      <div className="mx-auto max-w-3xl px-4 py-12 space-y-6">
        <header className="rounded-pebble border border-border bg-card p-8 shadow-depth-3 flex items-start gap-5">
          <AtlasMascot
            pose={status === "valid" ? "celebrating" : "thinking"}
            size={88}
            accessory="graduation-cap"
            animate
          />
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
              Atlas verifier
            </p>
            <h1 className="page-title text-3xl">{credential.universalConcept.name}</h1>
            <p className="mt-1 text-sm text-ink-muted">
              Verifying credential issued to{" "}
              <span className="font-semibold text-ink">{credential.student.name}</span>
              {credential.student.university?.name && (
                <>
                  {" "}at{" "}
                  <span className="font-semibold">{credential.student.university.name}</span>
                </>
              )}
              .
            </p>
          </div>
        </header>

        <section
          className={cn(
            "rounded-pebble border-2 p-6 shadow-depth-2",
            status === "valid" && "border-progress/40 bg-progress-soft",
            status === "invalid" && "border-destructive/40 bg-destructive/10",
            status === "revoked" && "border-momentum/40 bg-momentum-soft",
          )}
        >
          <div className="flex items-center gap-3">
            {status === "valid" && (
              <ShieldCheck className="h-8 w-8 text-progress-deep" strokeWidth={2.4} />
            )}
            {status === "invalid" && (
              <ShieldAlert className="h-8 w-8 text-destructive" strokeWidth={2.4} />
            )}
            {status === "revoked" && (
              <ShieldAlert className="h-8 w-8 text-momentum-deep" strokeWidth={2.4} />
            )}
            <div className="min-w-0 flex-1">
              <p
                className={cn(
                  "text-2xl font-bold tracking-tight",
                  status === "valid" && "text-progress-deep",
                  status === "invalid" && "text-destructive",
                  status === "revoked" && "text-momentum-deep",
                )}
              >
                {status === "valid"
                  ? "Signature verified"
                  : status === "revoked"
                    ? "Credential revoked"
                    : "Signature does not match"}
              </p>
              <p className="text-sm text-ink-muted mt-0.5">
                {status === "valid" &&
                  "Atlas's ed25519 signature checks out against the public key on this issuer."}
                {status === "invalid" &&
                  (verifyError ?? "The signature is malformed or doesn't match the evidence root.")}
                {status === "revoked" &&
                  (credential.revocationReason ??
                    "The issuer revoked this credential. Atlas no longer endorses it.")}
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-pebble border border-border bg-card p-6 shadow-depth-1 space-y-4">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-pill bg-summit-soft text-summit">
              <Award className="h-5 w-5" strokeWidth={2.4} />
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                Mastery level
              </p>
              <div className="flex items-center gap-1 mt-0.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star
                    key={i}
                    className={cn(
                      "h-4 w-4",
                      i < credential.level ? "fill-summit text-summit" : "text-ink-subtle",
                    )}
                  />
                ))}
                <span className="ml-2 text-sm font-bold text-ink-strong">
                  Level {credential.level}
                </span>
              </div>
            </div>
            <Badge
              variant="outline"
              className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-border bg-card text-ink-muted"
            >
              <Calendar className="h-3 w-3 mr-1" />
              {format(credential.issuedAt, "MMM d, yyyy")}
            </Badge>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Stat label="pKnown" value={`${(evidence.pKnown * 100).toFixed(0)}%`} />
            <Stat label="Courses" value={evidence.counts.contributingCourses.toString()} />
            <Stat label="Questions" value={evidence.counts.answeredQuestions.toString()} />
            <Stat label="Adaptive tests" value={evidence.counts.adaptiveTests.toString()} />
          </div>

          {evidence.sourceCourseCodes.length > 0 && (
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted mb-1.5">
                Contributing courses
              </p>
              <div className="flex flex-wrap gap-1.5">
                {evidence.sourceCourseCodes.map((c) => (
                  <Badge
                    key={c}
                    variant="outline"
                    className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-border bg-card text-ink-muted"
                  >
                    {c}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          <div className="border-t border-border pt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-[11px] text-ink-muted">
            <KV label="Signature">
              <code className="text-ink break-all font-mono">
                {credential.algorithmicSignature.slice(0, 32)}…
              </code>
            </KV>
            <KV label="Key id">
              <code className="text-ink font-mono">{credential.signingKeyId}</code>
            </KV>
            <KV label="Evidence root">
              <code className="text-ink break-all font-mono">
                {credential.evidenceMerkleRoot.slice(0, 32)}…
              </code>
            </KV>
            <KV label="Verifications">
              <span className="text-ink font-mono">
                {credential._count.verificationLogs} previous loads
              </span>
            </KV>
          </div>
        </section>

        <footer className="rounded-card border border-border bg-card p-4 text-[11px] text-ink-subtle leading-relaxed flex items-start gap-2">
          <Sparkles className="h-3 w-3 mt-0.5 shrink-0" />
          <p className="flex-1">
            Atlas issues credentials under{" "}
            <a
              href="/.well-known/atlas-credentials.json"
              className="text-thinking font-semibold hover:underline"
            >
              this verifier registry
            </a>
            . Each credential is signed with EdDSA-2022 (ed25519) and
            anchored to a Merkle root of the underlying evidence so the
            verifier can prove the data hasn't been tampered with.
          </p>
          {credential.student.handle && (
            <a
              href={`/u/${credential.student.handle}`}
              className="inline-flex items-center gap-1 text-thinking font-semibold hover:underline shrink-0"
            >
              Portfolio <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </footer>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-tile border border-border bg-card p-3">
      <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
        {label}
      </p>
      <p className="mt-0.5 text-base font-bold tabular-nums text-ink-strong">{value}</p>
    </div>
  );
}

function KV({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
        {label}
      </p>
      <div className="mt-0.5">{children}</div>
    </div>
  );
}
