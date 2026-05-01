/**
 * Phase 16 — pure-function smoke for credential signing + level mapping.
 *
 * No DB. Hermetic — generates a fresh ed25519 keypair at test start and
 * stuffs it into env so the signer + verifier resolve.
 *
 * Run:
 *   npx tsx scripts/eval/credentials-smoke.ts
 *
 * Exit codes:
 *   0 — all assertions held
 *   1 — any assertion failed
 */

import { generateKeyPair, exportJWK } from "jose";
import {
  canonicalizeJson,
  computeEvidenceMerkleRoot,
  signCredentialEvidence,
  verifyCredentialSignature,
  _resetKeyCacheForTest,
} from "../../src/lib/services/credentials/signer";
import { levelFromMetrics } from "../../src/lib/services/credentials/issuer";
import { isValidHandle, LEVEL_THRESHOLDS } from "../../src/lib/types/credentials";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error(`  ✗ ${msg}`);
    failed++;
  } else {
    console.log(`  ✓ ${msg}`);
  }
}

async function setupKey() {
  const { privateKey } = await generateKeyPair("EdDSA", {
    crv: "Ed25519",
    extractable: true,
  });
  const jwk = await exportJWK(privateKey);
  process.env.CREDENTIAL_SIGNING_KEY = JSON.stringify(jwk);
  process.env.CREDENTIAL_KEY_ID = "atlas-test-key";
  _resetKeyCacheForTest();
}

async function main() {
  await setupKey();

  // ── canonicalizeJson stability ─────────────────────────────────────
  {
    console.log("[canonicalizeJson]");
    const a = canonicalizeJson({ b: 1, a: 2 });
    const b = canonicalizeJson({ a: 2, b: 1 });
    assert(a === b, "key-order independent");
    assert(
      canonicalizeJson({ x: [1, 2, { y: 3 }] }) === '{"x":[1,2,{"y":3}]}',
      "deterministic shape",
    );
    assert(canonicalizeJson(null) === "null", "null handled");
    assert(canonicalizeJson([]) === "[]", "empty array handled");
  }

  // ── computeEvidenceMerkleRoot determinism + collision resistance ──
  {
    console.log("[computeEvidenceMerkleRoot]");
    const e1 = { universalConceptName: "Big-O", pKnown: 0.92 };
    const e2 = { pKnown: 0.92, universalConceptName: "Big-O" };
    assert(
      computeEvidenceMerkleRoot(e1) === computeEvidenceMerkleRoot(e2),
      "key-order doesn't change root",
    );
    const r1 = computeEvidenceMerkleRoot({ pKnown: 0.92 });
    const r2 = computeEvidenceMerkleRoot({ pKnown: 0.93 });
    assert(r1 !== r2, "small change → different root");
    assert(r1.length === 64, "sha256 hex root is 64 chars");
  }

  // ── signCredentialEvidence + verifyCredentialSignature round-trip ──
  {
    console.log("[sign + verify round-trip]");
    const evidence = {
      universalConceptName: "Big-O notation",
      universalConceptSlug: "big-o-notation",
      pKnown: 0.93,
      counts: {
        answeredQuestions: 24,
        workAnalyses: 3,
        adaptiveTests: 2,
        contributingCourses: 2,
      },
      sourceCourseCodes: ["CS47", "CS106B"],
      lastEvidenceAt: "2026-04-29T12:00:00.000Z",
    };
    const signed = await signCredentialEvidence(evidence);
    assert(signed.signature.length > 80, "signature looks like base64url ed25519");
    assert(signed.keyId === "atlas-test-key", "keyId comes from env");

    const ok = await verifyCredentialSignature({
      evidence,
      storedMerkleRoot: signed.merkleRoot,
      signature: signed.signature,
      signingKeyId: signed.keyId,
    });
    assert(ok.valid === true, "round-trip verifies");
  }

  // ── tampered evidence ───────────────────────────────────────────────
  {
    console.log("[tampered evidence rejected]");
    const evidence = { foo: "bar", n: 42 };
    const signed = await signCredentialEvidence(evidence);
    const tampered = await verifyCredentialSignature({
      evidence: { foo: "bar", n: 43 }, // <- changed
      storedMerkleRoot: signed.merkleRoot,
      signature: signed.signature,
      signingKeyId: signed.keyId,
    });
    assert(tampered.valid === false, "evidence change → invalid");
    assert(
      tampered.reason === "evidence-merkle-root-mismatch",
      "reason calls out merkle mismatch",
    );
  }

  // ── tampered signature ──────────────────────────────────────────────
  {
    console.log("[tampered signature rejected]");
    const evidence = { foo: "bar" };
    const signed = await signCredentialEvidence(evidence);
    const garbled = signed.signature.slice(0, -2) + "AB";
    const verify = await verifyCredentialSignature({
      evidence,
      storedMerkleRoot: signed.merkleRoot,
      signature: garbled,
      signingKeyId: signed.keyId,
    });
    assert(verify.valid === false, "garbled signature → invalid");
    assert(verify.reason === "signature-invalid", "reason = signature-invalid");
  }

  // ── wrong keyId rejected ───────────────────────────────────────────
  {
    console.log("[wrong keyId rejected]");
    const evidence = { foo: "bar" };
    const signed = await signCredentialEvidence(evidence);
    const wrong = await verifyCredentialSignature({
      evidence,
      storedMerkleRoot: signed.merkleRoot,
      signature: signed.signature,
      signingKeyId: "nope",
    });
    assert(wrong.valid === false, "key-id mismatch → invalid");
    assert(
      wrong.reason?.startsWith("signing-key-mismatch") === true,
      "reason calls out key mismatch",
    );
  }

  // ── levelFromMetrics band boundaries ───────────────────────────────
  {
    console.log("[levelFromMetrics]");
    assert(levelFromMetrics(0.84, 100) === null, "below 0.85 → null");
    assert(levelFromMetrics(0.85, 7) === null, "below 8 evidence → null");
    assert(levelFromMetrics(0.85, 8) === 1, "0.85 + 8 → L1");
    assert(levelFromMetrics(0.88, 12) === 2, "0.88 + 12 → L2");
    assert(levelFromMetrics(0.92, 16) === 3, "0.92 + 16 → L3");
    assert(levelFromMetrics(0.95, 24) === 4, "0.95 + 24 → L4");
    assert(levelFromMetrics(0.97, 32) === 5, "0.97 + 32 → L5");
    assert(levelFromMetrics(0.99, 100) === 5, "well above all → L5");
    assert(
      levelFromMetrics(0.92, 100) === 3,
      "0.92 with abundant evidence still capped at L3 by pKnown",
    );
  }

  {
    console.log("[LEVEL_THRESHOLDS shape]");
    assert(LEVEL_THRESHOLDS.length === 5, "5 levels exposed");
    assert(LEVEL_THRESHOLDS[0][0] === 1, "first level is 1");
    assert(LEVEL_THRESHOLDS[4][0] === 5, "last level is 5");
  }

  // ── Handle validation ──────────────────────────────────────────────
  {
    console.log("[isValidHandle]");
    assert(isValidHandle("karan-vazirani") === true, "good handle accepted");
    assert(isValidHandle("ab") === false, "too short rejected");
    assert(isValidHandle("a".repeat(31)) === false, "too long rejected");
    assert(isValidHandle("-leading") === false, "leading hyphen rejected");
    assert(isValidHandle("trailing-") === false, "trailing hyphen rejected");
    assert(isValidHandle("HasUpper") === false, "uppercase rejected");
    assert(isValidHandle("has space") === false, "space rejected");
    assert(isValidHandle("u-1") === true, "minimum length accepted");
  }

  if (failed > 0) {
    console.error(`\n[fail] ${failed} assertion(s) failed`);
    process.exit(1);
  }
  console.log("\n[pass] all credentials smoke assertions held");
  process.exit(0);
}

void main();
