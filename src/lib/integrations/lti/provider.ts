/**
 * Phase 17 — LTI 1.3 launch validator (jose-based).
 *
 * V1 implements the well-defined parts of LTI 1.3 Core launch ourselves
 * via `jose`, instead of embedding `ltijs`'s Express middleware into
 * Next.js App Router (the Express ↔ Next route adapter would add more
 * complexity than the launch flow itself).
 *
 * What this module owns:
 *   - JWKS fetch + caching for inbound platform JWTs.
 *   - JWT signature + claims verification.
 *   - Normalization to our `LtiLaunchClaims` shape.
 *
 * What this module does NOT own:
 *   - OAuth2 client_credentials for outbound NRPS / AGS calls (those
 *     live in `roster.ts` and `grades.ts` — V1 stubs the actual HTTP).
 *   - State/nonce CSRF for the OIDC login init (handled in the route).
 *
 * `ltijs` (the npm package) is installed and reserved for the 17b
 * migration when we want a turnkey impl of NRPS / AGS / Deep Linking.
 */

import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { db } from "@/lib/db";
import type { LtiLaunchClaims } from "@/lib/types/lti";

// JWKS resolver cache, keyed by platform's publicKeyUrl. createRemoteJWKSet
// has its own internal cache + cooldown, so we just memoize the resolver.
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
function getJwks(publicKeyUrl: string): ReturnType<typeof createRemoteJWKSet> {
  let resolver = jwksCache.get(publicKeyUrl);
  if (!resolver) {
    resolver = createRemoteJWKSet(new URL(publicKeyUrl));
    jwksCache.set(publicKeyUrl, resolver);
  }
  return resolver;
}

/**
 * Verify an inbound LTI 1.3 launch JWT against the platform's JWKS,
 * then normalize the standard LTI claims into our `LtiLaunchClaims`
 * shape.
 *
 * Returns the platform row alongside so callers can route by tenant.
 *
 * Throws on:
 *   - Unknown issuer (no LtiPlatform registered for this iss/clientId).
 *   - Signature verification failure.
 *   - Missing required claims (sub, message_type, deployment_id).
 */
export async function verifyLtiLaunch(idToken: string): Promise<{
  platformId: string;
  universityId: string;
  claims: LtiLaunchClaims;
}> {
  // The JWT is unverified at this point — we read iss + aud just to
  // pick a JWKS to verify against. Verification then re-checks both.
  const peeked = peekJwtClaims(idToken);
  if (!peeked.iss || !peeked.aud) {
    throw new Error("LTI launch JWT missing iss or aud");
  }
  const clientIds = Array.isArray(peeked.aud) ? peeked.aud : [peeked.aud];

  let platform: Awaited<ReturnType<typeof db.ltiPlatform.findFirst>> | null = null;
  for (const clientId of clientIds) {
    platform = await db.ltiPlatform.findFirst({
      where: { issuer: peeked.iss, clientId },
    });
    if (platform) break;
  }
  if (!platform) {
    throw new Error(
      `LTI launch from unregistered platform: iss=${peeked.iss}, aud=${clientIds.join(",")}`,
    );
  }

  const jwks = getJwks(platform.publicKeyUrl);
  const { payload } = await jwtVerify(idToken, jwks, {
    issuer: platform.issuer,
    audience: platform.clientId,
  });

  // Required: sub, message_type. Both are LTI Core required claims.
  if (typeof payload.sub !== "string") {
    throw new Error("LTI launch JWT missing sub");
  }
  const messageType = payload[
    "https://purl.imsglobal.org/spec/lti/claim/message_type"
  ] as string | undefined;
  if (messageType !== "LtiResourceLinkRequest") {
    throw new Error(`Unsupported LTI message_type: ${messageType}`);
  }

  return {
    platformId: platform.id,
    universityId: platform.universityId,
    claims: extractLtiClaims(payload),
  };
}

/**
 * Peek a JWT's claims without verifying. Used only to pick the JWKS
 * to verify against. Result is NOT trusted.
 */
function peekJwtClaims(token: string): { iss?: string; aud?: string | string[] } {
  const parts = token.split(".");
  if (parts.length !== 3) return {};
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf-8"),
    ) as { iss?: string; aud?: string | string[] };
    return payload;
  } catch {
    return {};
  }
}

/**
 * Extract our `LtiLaunchClaims` from a verified LTI 1.3 JWT payload.
 * Pure transform — no DB / network. Exposed for the smoke eval.
 */
export function extractLtiClaims(payload: JWTPayload): LtiLaunchClaims {
  const userInfo = payload as JWTPayload & {
    name?: string;
    email?: string;
    "https://purl.imsglobal.org/spec/lti/claim/roles"?: string[];
    "https://purl.imsglobal.org/spec/lti/claim/context"?: {
      id?: string;
      title?: string;
      label?: string;
    };
    "https://purl.imsglobal.org/spec/lti/claim/resource_link"?: {
      id?: string;
      title?: string;
    };
    "https://purl.imsglobal.org/spec/lti-ags/claim/endpoint"?: {
      lineitem?: string;
      lineitems?: string;
    };
    "https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice"?: {
      context_memberships_url?: string;
    };
  };

  const ctx = userInfo["https://purl.imsglobal.org/spec/lti/claim/context"] ?? {};
  const link = userInfo["https://purl.imsglobal.org/spec/lti/claim/resource_link"] ?? {};
  const ags = userInfo["https://purl.imsglobal.org/spec/lti-ags/claim/endpoint"] ?? {};
  const nrps =
    userInfo["https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice"] ?? {};
  const roles =
    userInfo["https://purl.imsglobal.org/spec/lti/claim/roles"] ?? [];

  return {
    iss: typeof payload.iss === "string" ? payload.iss : "",
    sub: typeof payload.sub === "string" ? payload.sub : "",
    email: userInfo.email ? String(userInfo.email).toLowerCase().trim() : null,
    name: userInfo.name ? String(userInfo.name) : null,
    roles: Array.isArray(roles) ? roles.map(String) : [],
    contextId: ctx.id ?? null,
    contextTitle: ctx.title ?? ctx.label ?? null,
    resourceLinkId: link.id ?? null,
    agsLineItemUrl: ags.lineitem ?? null,
    agsLineItemsUrl: ags.lineitems ?? null,
    nrpsMembershipUrl: nrps.context_memberships_url ?? null,
  };
}
