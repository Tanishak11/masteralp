/**
 * Phase 16 — Verifiable Mastery Credential shared types.
 *
 * The DB tables (`mastery_credentials`, `credential_verification_logs`)
 * live in prisma/schema.prisma. The shapes here capture the in-memory +
 * wire-format views.
 */

// ─── Levels ─────────────────────────────────────────────────────────────

/** 1 = baseline mastery, 5 = expert. Mapped from pKnown × evidence-count. */
export type CredentialLevel = 1 | 2 | 3 | 4 | 5;

/** Eligibility band thresholds. Tuple is [pKnownFloor, evidenceCountFloor]. */
export const LEVEL_THRESHOLDS: ReadonlyArray<[CredentialLevel, number, number]> = [
  [1, 0.85, 8],
  [2, 0.88, 12],
  [3, 0.92, 16],
  [4, 0.95, 24],
  [5, 0.97, 32],
];

// ─── Eligibility ────────────────────────────────────────────────────────

export interface EligibilityResult {
  eligible: boolean;
  /** Highest level the student qualifies for; null when ineligible. */
  level: CredentialLevel | null;
  /** Why-not text when ineligible (UI shows it as the disabled-button tooltip). */
  reason?: string;
  pKnown?: number;
  supportingEvidenceCount?: number;
}

// ─── Evidence (signed) ──────────────────────────────────────────────────

/**
 * Canonical evidence blob persisted on the credential. Kept narrow on
 * purpose — every field is content-addressable and travels with the
 * credential. Free-text expansion is left to the UI rendering layer.
 *
 * The evidence blob is hashed with SHA-256 (after stable JSON
 * canonicalization) to produce the merkle root that's signed.
 */
export interface CredentialEvidence {
  /** Snapshot of the universal concept name at issue time (so revoking a
   *  rename doesn't invalidate the credential). */
  universalConceptName: string;
  universalConceptSlug: string;

  /** BKT posterior at issue time. */
  pKnown: number;

  /** Aggregate counts the verifier shows in the audit summary. */
  counts: {
    answeredQuestions: number;
    workAnalyses: number;
    adaptiveTests: number;
    contributingCourses: number;
  };

  /** Distinct course codes that contributed evidence (denormalized so
   *  rebrands don't break verification). */
  sourceCourseCodes: string[];

  /** ISO timestamp of the most recent learning event that contributed. */
  lastEvidenceAt: string;
}

// ─── Persisted credential view ──────────────────────────────────────────

/** Issuer-side view returned to the student after issuance. */
export interface IssuedCredential {
  id: string;
  studentId: string;
  universalConceptId: string;
  universalConceptName: string;
  level: CredentialLevel;
  evidenceMerkleRoot: string;
  evidence: CredentialEvidence;
  algorithmicSignature: string;
  signingKeyId: string;
  issuedAt: string;
  revokedAt: string | null;
  revocationReason: string | null;
}

// ─── Verifier result ────────────────────────────────────────────────────

export interface VerifyResult {
  /** True iff signature verified AND evidence merkleRoot matches AND
   *  the credential isn't revoked. */
  valid: boolean;
  signatureVerified: boolean;
  /** True iff `recompute(evidence) === storedRoot`. */
  evidenceIntact: boolean;
  revoked: boolean;
  revocationReason?: string;
  credential?: PublicCredentialView;
  /** Set when valid=false to explain. */
  reason?: string;
}

/** Public-safe view exposed by the verifier API + portfolio pages. */
export interface PublicCredentialView {
  id: string;
  level: CredentialLevel;
  universalConceptName: string;
  universalConceptSlug: string;
  studentName: string;
  studentHandle: string | null;
  studentUniversity: string | null;
  evidence: CredentialEvidence;
  issuedAt: string;
  signingKeyId: string;
  revoked: boolean;
}

// ─── Handle validation ──────────────────────────────────────────────────

/** Public portfolio handle: lowercase letters, digits, hyphens, 3–30 chars. */
export const HANDLE_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])?$/;

export function isValidHandle(s: string): boolean {
  return HANDLE_REGEX.test(s);
}
