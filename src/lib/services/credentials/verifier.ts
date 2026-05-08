/**
 * Phase 16 — credential verifier.
 *
 * Public-side: anyone can call this with a credentialId. Returns
 * `valid` only when (a) signature verifies, (b) evidence merkle root
 * matches the stored value (catches tampering), and (c) credential
 * isn't revoked.
 *
 * The `recordVerificationLog` helper writes a privacy-safe row to
 * `credential_verification_logs` (sha256(ip + ATLAS_VERIFY_SALT)) so
 * we can show "verified 47 times" on the public page without storing
 * raw IPs.
 */

import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type {
  CredentialEvidence,
  CredentialLevel,
  PublicCredentialView,
  VerifyResult,
} from "@/lib/types/credentials";
import { verifyCredentialSignature } from "./signer";

const SYSTEM_VERIFIER_USER_ID = "system:credential-verifier";

/**
 * Synthesize an HMAC-style salt the first time we hash an IP if the
 * env isn't configured. Random per-process salt means logs stay
 * pseudonymous even when the operator forgot to set ATLAS_VERIFY_SALT
 * — but ip-to-hash isn't stable across deploys, so dedupe accuracy is
 * lost. /ops should surface a warning when this fallback fires.
 */
let _fallbackSalt: string | null = null;
function getVerifySalt(): string {
  const env = process.env.ATLAS_VERIFY_SALT;
  if (env && env.length >= 16) return env;
  if (!_fallbackSalt) {
    _fallbackSalt = randomBytes(32).toString("base64url");
    logger.warn(
      "ATLAS_VERIFY_SALT not set; using per-process fallback (ipHash not stable across restarts)",
    );
  }
  return _fallbackSalt;
}

export function hashIpForVerifier(ip: string): string {
  return createHash("sha256")
    .update(ip + ":" + getVerifySalt())
    .digest("hex");
}

// ─── Public verifier ───────────────────────────────────────────────────

export async function verifyCredential(credentialId: string): Promise<VerifyResult> {
  const row = await db.masteryCredential.findUnique({
    where: { id: credentialId },
    select: {
      id: true,
      level: true,
      universalConceptId: true,
      evidenceMerkleRoot: true,
      evidence: true,
      algorithmicSignature: true,
      signingKeyId: true,
      issuedAt: true,
      revokedAt: true,
      revocationReason: true,
      universalConcept: { select: { name: true, slug: true } },
      student: {
        select: {
          name: true,
          handle: true,
          university: { select: { name: true } },
        },
      },
    },
  });
  if (!row) {
    return {
      valid: false,
      signatureVerified: false,
      evidenceIntact: false,
      revoked: false,
      reason: "credential-not-found",
    };
  }

  const evidence = row.evidence as unknown as CredentialEvidence;

  const sigCheck = await verifyCredentialSignature({
    evidence,
    storedMerkleRoot: row.evidenceMerkleRoot,
    signature: row.algorithmicSignature,
    signingKeyId: row.signingKeyId,
  });
  const signatureVerified = sigCheck.valid;
  const evidenceIntact = sigCheck.reason !== "evidence-merkle-root-mismatch";

  const revoked = row.revokedAt !== null;

  const credential: PublicCredentialView = {
    id: row.id,
    level: row.level as CredentialLevel,
    universalConceptName: row.universalConcept.name,
    universalConceptSlug: row.universalConcept.slug,
    studentName: row.student.name,
    studentHandle: row.student.handle,
    studentUniversity: row.student.university?.name ?? null,
    evidence,
    issuedAt: row.issuedAt.toISOString(),
    signingKeyId: row.signingKeyId,
    revoked,
  };

  if (revoked) {
    return {
      valid: false,
      signatureVerified,
      evidenceIntact,
      revoked: true,
      revocationReason: row.revocationReason ?? undefined,
      credential,
      reason: "credential-revoked",
    };
  }

  if (!sigCheck.valid) {
    return {
      valid: false,
      signatureVerified,
      evidenceIntact,
      revoked: false,
      credential,
      reason: sigCheck.reason ?? "signature-invalid",
    };
  }

  return {
    valid: true,
    signatureVerified: true,
    evidenceIntact: true,
    revoked: false,
    credential,
  };
}

// ─── Audit log ─────────────────────────────────────────────────────────

export async function recordVerificationLog(args: {
  credentialId: string;
  ip: string;
  verifierIdent?: string | null;
  userAgent?: string | null;
}): Promise<void> {
  const ipHash = hashIpForVerifier(args.ip);
  try {
    await db.credentialVerificationLog.create({
      data: {
        credentialId: args.credentialId,
        ipHash,
        verifierIdent: args.verifierIdent ?? null,
        userAgent: args.userAgent ?? null,
      },
    });
  } catch (err) {
    logger.warn("recordVerificationLog: failed", {
      credentialId: args.credentialId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // Best-effort LearningEvent telemetry (system user; no FK).
  try {
    await db.learningEvent.create({
      data: {
        type: "CREDENTIAL_VERIFIED",
        userId: SYSTEM_VERIFIER_USER_ID,
        payload: {
          credentialId: args.credentialId,
          ipHash,
          verifierIdent: args.verifierIdent ?? null,
        },
      },
    });
  } catch (err) {
    logger.warn("CREDENTIAL_VERIFIED event failed", {
      credentialId: args.credentialId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
