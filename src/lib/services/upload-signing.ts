import { createHmac } from "crypto";

// ── Direct-upload HMAC handshake ─────────────────────────────────────────
//
// Shared helper used by:
//   • /api/materials/upload/signed-url  — mints the handshake
//   • /api/materials/upload/finalize    — verifies the handshake
//
// The HMAC binds (userId, path, mimeType, fileSize, expiresAt) together so
// the finalize endpoint can trust those fields without trusting the client.
// Reuses NEXTAUTH_SECRET so we don't ship another mandatory env var.

function getSigningSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error(
      "NEXTAUTH_SECRET / AUTH_SECRET must be set for direct upload signing"
    );
  }
  return secret;
}

export function signUploadHandshake(
  userId: string,
  path: string,
  mimeType: string,
  fileSize: number,
  expiresAt: number
): string {
  const payload = `${userId}|${path}|${mimeType}|${fileSize}|${expiresAt}`;
  return createHmac("sha256", getSigningSecret()).update(payload).digest("hex");
}

export function verifyUploadHandshake(
  userId: string,
  path: string,
  mimeType: string,
  fileSize: number,
  expiresAt: number,
  signature: string
): boolean {
  if (Date.now() > expiresAt) return false;
  const expected = signUploadHandshake(
    userId,
    path,
    mimeType,
    fileSize,
    expiresAt
  );
  return timingSafeEqual(expected, signature);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
