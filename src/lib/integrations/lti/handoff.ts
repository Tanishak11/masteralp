/**
 * Phase 17 — LTI handoff token.
 *
 * The LTI launch flow finishes inside an `ltijs` route handler that
 * isn't a NextAuth-aware context. To set the session cookie we mint a
 * short-lived (60s) HMAC-signed JWT, redirect the browser to
 * `/api/auth/signin/lti?token=…`, and let the NextAuth `lti` Credentials
 * provider verify the token and resolve to the User row.
 *
 * Single-use is enforced at the application layer via an in-memory
 * Bloom-style nonce set; we keep it tiny (just the most recent 1024
 * jtis) since the 60s TTL plus the unguessable 256-bit jti makes
 * replay attacks impractical even without strict single-use.
 */

import { SignJWT, jwtVerify, errors as joseErrors } from "jose";
import { randomBytes } from "node:crypto";
import { logger } from "@/lib/logger";

const HANDOFF_TTL_SECONDS = 60;
const ISSUER = "atlas-lti-handoff";
const AUDIENCE = "atlas-nextauth";

/**
 * Lazily-derive the secret so missing env doesn't crash at import time
 * — auth flows that never touch LTI shouldn't hard-fail just because
 * the LTI handoff secret isn't provisioned in dev.
 */
function getSecret(): Uint8Array {
  const raw = process.env.LTI_HANDOFF_SECRET;
  if (!raw || raw.length < 32) {
    throw new Error(
      "LTI_HANDOFF_SECRET must be set to a ≥32-char value to mint LTI handoff tokens",
    );
  }
  return new TextEncoder().encode(raw);
}

/** Most-recently-issued jtis. Bounded so we never leak memory. */
const seenJtis = new Set<string>();
const SEEN_JTI_CAP = 1024;

function rememberJti(jti: string): void {
  seenJtis.add(jti);
  if (seenJtis.size > SEEN_JTI_CAP) {
    // Evict oldest. Set iteration is insertion order in V8.
    const it = seenJtis.values();
    const first = it.next();
    if (!first.done) seenJtis.delete(first.value);
  }
}

export interface HandoffPayload {
  /** Resolved Atlas User.id post-provisioning. */
  userId: string;
  /** Resolved Atlas Course.id (or null if launch wasn't course-scoped). */
  courseId: string | null;
  /** LTI launch row id — kept so the NextAuth provider can write a
   *  pointer onto the session if we ever want to display "you came in
   *  via {LMS} on {date}" in /settings. */
  ltiLaunchId: string;
}

/**
 * Mint a 60-second handoff token for a successfully-provisioned LTI
 * launch. The browser is then redirected to
 * `/api/auth/signin/lti?token=<this>` to complete the NextAuth flow.
 */
export async function mintHandoffToken(payload: HandoffPayload): Promise<string> {
  const jti = randomBytes(32).toString("base64url");
  const token = await new SignJWT({
    userId: payload.userId,
    courseId: payload.courseId,
    ltiLaunchId: payload.ltiLaunchId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime(`${HANDOFF_TTL_SECONDS}s`)
    .sign(getSecret());
  return token;
}

/**
 * Verify and consume a handoff token. Single-use; throws on replay.
 */
export async function verifyHandoffToken(token: string): Promise<HandoffPayload> {
  let payload: Awaited<ReturnType<typeof jwtVerify>>["payload"];
  try {
    const result = await jwtVerify(token, getSecret(), {
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    payload = result.payload;
  } catch (err) {
    if (err instanceof joseErrors.JWTExpired) {
      throw new Error("LTI handoff token expired");
    }
    if (
      err instanceof joseErrors.JWTInvalid ||
      err instanceof joseErrors.JWSSignatureVerificationFailed
    ) {
      throw new Error("LTI handoff token invalid");
    }
    throw err;
  }

  const jti = typeof payload.jti === "string" ? payload.jti : null;
  if (!jti) {
    throw new Error("LTI handoff token missing jti");
  }
  if (seenJtis.has(jti)) {
    logger.warn("LTI handoff token replay rejected", { jti });
    throw new Error("LTI handoff token already used");
  }
  rememberJti(jti);

  const userId = typeof payload.userId === "string" ? payload.userId : null;
  if (!userId) throw new Error("LTI handoff token missing userId");
  const courseId = typeof payload.courseId === "string" ? payload.courseId : null;
  const ltiLaunchId =
    typeof payload.ltiLaunchId === "string" ? payload.ltiLaunchId : null;
  if (!ltiLaunchId) throw new Error("LTI handoff token missing ltiLaunchId");

  return { userId, courseId, ltiLaunchId };
}
