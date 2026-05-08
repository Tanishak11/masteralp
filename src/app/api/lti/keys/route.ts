/**
 * Phase 17 — LTI tool's JWKS endpoint.
 *
 * Platforms (Canvas/Blackboard/Moodle) fetch our public keys from here
 * to verify tokens *we* sign in the OAuth2 client_credentials flow
 * (when our roster sync / grade push fetches an access token).
 *
 * `LTI_KEY` is the JSON-serialized JWK (private). We only ever serve
 * the public half. Generation: see scripts/admin/generate-lti-keypair.ts
 * (op follow-up; see plan).
 *
 * V1 stub: serves an empty keyset when `LTI_KEY` is unset, so dev /
 * preview environments don't 500 on an unauthenticated probe.
 */

import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET() {
  const ltiKey = process.env.LTI_KEY;
  if (!ltiKey) {
    // Empty keyset — platforms will reject our outbound calls until
    // a real key is provisioned. JWKS endpoint should always 200,
    // never 500, per RFC 7517.
    return NextResponse.json({ keys: [] });
  }
  try {
    const jwk = JSON.parse(ltiKey) as Record<string, unknown>;
    // Strip private fields. RSA: d, p, q, dp, dq, qi. EC: d.
    const PRIVATE_FIELDS = ["d", "p", "q", "dp", "dq", "qi"];
    const publicJwk: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(jwk)) {
      if (!PRIVATE_FIELDS.includes(k)) publicJwk[k] = v;
    }
    if (!publicJwk.use) publicJwk.use = "sig";
    return NextResponse.json({ keys: [publicJwk] });
  } catch (err) {
    logger.error("LTI JWKS endpoint: LTI_KEY parse failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ keys: [] });
  }
}
