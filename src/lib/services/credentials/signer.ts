/**
 * Phase 16 — credential signer.
 *
 * ed25519 signing + verification via `jose` (already installed).
 *
 * The signing flow:
 *   1. Canonicalize the evidence blob to bytes via stable JSON ordering.
 *   2. SHA-256 → 32-byte digest = the "merkle root" (named for
 *      forward-compat with multi-evidence merkle trees in 16b).
 *   3. ed25519 sign the root with the issuer key.
 *   4. Store `{ signature: base64url(sig), keyId: process.env.CREDENTIAL_KEY_ID }`.
 *
 * Verification re-walks 1-2 from the stored evidence and checks the
 * signature against the public half of the recorded keyId.
 *
 * Public-key distribution: `/.well-known/atlas-credentials.json` serves
 * the public keys keyed by `kid`. External W3C VC verifiers can fetch
 * it offline; the in-process verifier just resolves from
 * `CREDENTIAL_SIGNING_KEY` (single-key V1; rotation is 16b).
 */

import { importJWK, exportJWK, type JWK } from "jose";
import { createHash, sign, verify } from "node:crypto";

// ─── Pure helpers (smoke-eval target) ───────────────────────────────────

/**
 * Stable JSON canonicalization: object keys sorted recursively, no
 * extra whitespace. Two payloads with the same content + the same
 * keys produce byte-identical canonical bytes.
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalizeJson).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const parts = keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`);
  return `{${parts.join(",")}}`;
}

/**
 * SHA-256 over the canonicalized evidence. Returns hex.
 *
 * Named "merkle root" because in 16b we'll switch to a true merkle
 * tree (one leaf per evidence item) so a credential can survive
 * partial-evidence redaction. V1 is just one root over the whole blob;
 * the verifier re-computes the same way.
 */
export function computeEvidenceMerkleRoot(evidence: unknown): string {
  const bytes = Buffer.from(canonicalizeJson(evidence), "utf-8");
  return createHash("sha256").update(bytes).digest("hex");
}

// ─── Key resolution ─────────────────────────────────────────────────────

interface ResolvedKeys {
  privateJwk: JWK;
  publicJwk: JWK;
  keyId: string;
}

let _cachedKeys: ResolvedKeys | null = null;

/**
 * Lazily resolve the issuer keypair from env. Throws if either env var
 * is missing — credential issuance fail-closed is the right default.
 *
 * Cached so repeat calls don't re-parse the JWK.
 */
function resolveKeys(): ResolvedKeys {
  if (_cachedKeys) return _cachedKeys;
  const raw = process.env.CREDENTIAL_SIGNING_KEY;
  const keyId = process.env.CREDENTIAL_KEY_ID;
  if (!raw || !keyId) {
    throw new Error(
      "CREDENTIAL_SIGNING_KEY and CREDENTIAL_KEY_ID must be set to issue credentials",
    );
  }
  let parsed: JWK;
  try {
    parsed = JSON.parse(raw) as JWK;
  } catch {
    throw new Error("CREDENTIAL_SIGNING_KEY must be a JSON-serialized JWK");
  }
  if (parsed.kty !== "OKP" || parsed.crv !== "Ed25519") {
    throw new Error("CREDENTIAL_SIGNING_KEY must be an Ed25519 OKP JWK");
  }
  // Public half = strip the `d` (private scalar) field.
  const { d: _d, ...publicJwk } = parsed;
  _cachedKeys = {
    privateJwk: parsed,
    publicJwk: publicJwk as JWK,
    keyId,
  };
  return _cachedKeys;
}

/** For tests only — reset the resolved-keys cache. */
export function _resetKeyCacheForTest(): void {
  _cachedKeys = null;
}

/** Return the public half of the issuer key (for the JWKS endpoint). */
export async function getIssuerPublicJwk(): Promise<{ keyId: string; publicJwk: JWK }> {
  const keys = resolveKeys();
  // Round-trip through importJWK + exportJWK so the result is normalized.
  const k = await importJWK(keys.publicJwk, "EdDSA");
  return {
    keyId: keys.keyId,
    publicJwk: { ...(await exportJWK(k as CryptoKey)), kid: keys.keyId, alg: "EdDSA", use: "sig" },
  };
}

// ─── Sign ───────────────────────────────────────────────────────────────

export interface SignResult {
  /** base64url-encoded ed25519 signature. */
  signature: string;
  /** Identifies which key was used (matches CREDENTIAL_KEY_ID env). */
  keyId: string;
  /** The merkle root that was signed (hex). */
  merkleRoot: string;
}

/**
 * Sign a credential evidence blob. Returns the signature + the merkle
 * root that was signed (so the caller can persist both verbatim).
 */
export async function signCredentialEvidence(
  evidence: unknown,
): Promise<SignResult> {
  const merkleRoot = computeEvidenceMerkleRoot(evidence);
  const keys = resolveKeys();
  const privateKey = await importJWK(keys.privateJwk, "EdDSA");
  // Node's `crypto.sign` accepts a KeyObject. jose's importJWK in
  // Node gives us a KeyObject (CryptoKey-shaped). For Ed25519, the
  // signing input is the raw bytes.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sigBuf = sign(null, Buffer.from(merkleRoot, "hex"), privateKey as any);
  return {
    signature: sigBuf.toString("base64url"),
    keyId: keys.keyId,
    merkleRoot,
  };
}

// ─── Verify ────────────────────────────────────────────────────────────

export interface VerifySignatureResult {
  valid: boolean;
  reason?: string;
}

/**
 * Verify a stored signature against a stored merkle root + evidence.
 * Returns invalid + reason for any failure: wrong key id, signature
 * mismatch, evidence tampering.
 *
 * The caller passes the *stored* merkleRoot AND the *stored* evidence
 * — we re-compute the root from evidence first (catches tampering)
 * before validating the signature.
 */
export async function verifyCredentialSignature(args: {
  evidence: unknown;
  storedMerkleRoot: string;
  signature: string;
  signingKeyId: string;
}): Promise<VerifySignatureResult> {
  const recomputed = computeEvidenceMerkleRoot(args.evidence);
  if (recomputed !== args.storedMerkleRoot) {
    return {
      valid: false,
      reason: "evidence-merkle-root-mismatch",
    };
  }

  let keys: ResolvedKeys;
  try {
    keys = resolveKeys();
  } catch (err) {
    return {
      valid: false,
      reason: err instanceof Error ? err.message : "key-resolution-failed",
    };
  }
  if (keys.keyId !== args.signingKeyId) {
    return {
      valid: false,
      reason: `signing-key-mismatch:expected=${keys.keyId} got=${args.signingKeyId}`,
    };
  }

  let publicKey;
  try {
    publicKey = await importJWK(keys.publicJwk, "EdDSA");
  } catch {
    return { valid: false, reason: "public-key-import-failed" };
  }

  let sigBytes: Buffer;
  try {
    sigBytes = Buffer.from(args.signature, "base64url");
  } catch {
    return { valid: false, reason: "signature-decode-failed" };
  }

  const ok = verify(
    null,
    Buffer.from(recomputed, "hex"),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    publicKey as any,
    sigBytes,
  );
  return ok ? { valid: true } : { valid: false, reason: "signature-invalid" };
}
