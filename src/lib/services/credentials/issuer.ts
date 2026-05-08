/**
 * Phase 16 — credential issuer.
 *
 * Three entry points:
 *   - `checkEligibility` — pure-ish (DB reads) eligibility + level mapping.
 *   - `assembleEvidenceFor` — re-export of evidence-assembler for tests.
 *   - `issueCredential` — full eligibility-check + sign + persist + audit.
 *
 * Idempotent on (studentId, universalConceptId, level): re-issuing the
 * same level returns the existing row. Issuing a strictly higher level
 * creates a new row.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  LEVEL_THRESHOLDS,
  type CredentialLevel,
  type EligibilityResult,
  type CredentialEvidence,
  type IssuedCredential,
} from "@/lib/types/credentials";
import { assembleCredentialEvidence } from "./evidence-assembler";
import { signCredentialEvidence } from "./signer";

// ─── Pure level mapping (smoke-eval target) ────────────────────────────

/**
 * Map (pKnown, evidenceCount) to the highest qualifying CredentialLevel,
 * or null when below L1.
 */
export function levelFromMetrics(
  pKnown: number,
  evidenceCount: number,
): CredentialLevel | null {
  let best: CredentialLevel | null = null;
  for (const [level, pFloor, evFloor] of LEVEL_THRESHOLDS) {
    if (pKnown >= pFloor && evidenceCount >= evFloor) {
      best = level;
    }
  }
  return best;
}

// ─── Eligibility ────────────────────────────────────────────────────────

export async function checkEligibility(args: {
  studentId: string;
  universalConceptId: string;
}): Promise<EligibilityResult> {
  const [ks, evidence] = await Promise.all([
    db.universalKnowledgeState.findUnique({
      where: {
        studentId_universalConceptId: {
          studentId: args.studentId,
          universalConceptId: args.universalConceptId,
        },
      },
      select: { pKnown: true },
    }),
    assembleCredentialEvidence(args),
  ]);

  if (!ks) {
    return {
      eligible: false,
      level: null,
      reason: "No cross-course mastery rollup for this concept yet.",
    };
  }
  if (!evidence) {
    return {
      eligible: false,
      level: null,
      reason: "No contributing course evidence yet.",
      pKnown: ks.pKnown,
    };
  }

  const evidenceCount =
    evidence.counts.answeredQuestions +
    evidence.counts.workAnalyses +
    evidence.counts.adaptiveTests * 4; // adaptive tests count more (multi-question)

  const level = levelFromMetrics(ks.pKnown, evidenceCount);
  if (level === null) {
    return {
      eligible: false,
      level: null,
      reason:
        ks.pKnown < 0.85
          ? `pKnown ${(ks.pKnown * 100).toFixed(1)}% < 85%`
          : `Need more evidence (${evidenceCount}/8 supporting items)`,
      pKnown: ks.pKnown,
      supportingEvidenceCount: evidenceCount,
    };
  }

  return {
    eligible: true,
    level,
    pKnown: ks.pKnown,
    supportingEvidenceCount: evidenceCount,
  };
}

// ─── Issue ──────────────────────────────────────────────────────────────

export interface IssueCredentialResult {
  credential: IssuedCredential;
  alreadyIssued: boolean;
}

/**
 * Full issuance flow. Idempotent on (studentId, universalConceptId, level):
 * the unique index on the table backs the upsert.
 *
 * Throws on:
 *   - Ineligibility (caller surfaces the reason to the student).
 *   - Missing signing key env (fail-closed).
 */
export async function issueCredential(args: {
  studentId: string;
  universalConceptId: string;
}): Promise<IssueCredentialResult> {
  const eligibility = await checkEligibility(args);
  if (!eligibility.eligible || eligibility.level === null) {
    throw new Error(eligibility.reason ?? "Not eligible");
  }
  const evidence = await assembleCredentialEvidence(args);
  if (!evidence) {
    throw new Error("Eligibility passed but evidence assembly returned null");
  }

  // Idempotent shortcut.
  const existing = await db.masteryCredential.findUnique({
    where: {
      studentId_universalConceptId_level: {
        studentId: args.studentId,
        universalConceptId: args.universalConceptId,
        level: eligibility.level,
      },
    },
  });
  if (existing) {
    return {
      credential: rowToView(existing, evidence),
      alreadyIssued: true,
    };
  }

  const signed = await signCredentialEvidence(evidence);

  const created = await db.masteryCredential.create({
    data: {
      studentId: args.studentId,
      universalConceptId: args.universalConceptId,
      level: eligibility.level,
      evidenceMerkleRoot: signed.merkleRoot,
      evidence: evidence as unknown as object,
      algorithmicSignature: signed.signature,
      signingKeyId: signed.keyId,
    },
  });

  try {
    await db.learningEvent.create({
      data: {
        type: "CREDENTIAL_ISSUED",
        userId: args.studentId,
        payload: {
          credentialId: created.id,
          universalConceptId: args.universalConceptId,
          level: eligibility.level,
          signingKeyId: signed.keyId,
          supportingEvidenceCount: eligibility.supportingEvidenceCount ?? 0,
        },
      },
    });
  } catch (err) {
    logger.warn("CREDENTIAL_ISSUED event failed", {
      credentialId: created.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return {
    credential: rowToView(created, evidence),
    alreadyIssued: false,
  };
}

function rowToView(
  row: {
    id: string;
    studentId: string;
    universalConceptId: string;
    level: number;
    evidenceMerkleRoot: string;
    algorithmicSignature: string;
    signingKeyId: string;
    issuedAt: Date;
    revokedAt: Date | null;
    revocationReason: string | null;
  },
  evidence: CredentialEvidence,
): IssuedCredential {
  return {
    id: row.id,
    studentId: row.studentId,
    universalConceptId: row.universalConceptId,
    universalConceptName: evidence.universalConceptName,
    level: row.level as CredentialLevel,
    evidenceMerkleRoot: row.evidenceMerkleRoot,
    evidence,
    algorithmicSignature: row.algorithmicSignature,
    signingKeyId: row.signingKeyId,
    issuedAt: row.issuedAt.toISOString(),
    revokedAt: row.revokedAt?.toISOString() ?? null,
    revocationReason: row.revocationReason ?? null,
  };
}
