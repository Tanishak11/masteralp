/**
 * Phase 16 — GET /.well-known/atlas-credentials.json
 *
 * JWKS endpoint serving the public half of Atlas's credential signing
 * key(s). External verifiers (LinkedIn, Open Badges, employers' ATS
 * integrations) can fetch this to validate credentials offline.
 *
 * V1 ships one key. Multi-key rotation is 16b.
 */

import { NextResponse } from "next/server";
import { getIssuerPublicJwk } from "@/lib/services/credentials/signer";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { publicJwk } = await getIssuerPublicJwk();
    return NextResponse.json({ keys: [publicJwk] });
  } catch (err) {
    logger.error(".well-known/atlas-credentials: signing key not available", {
      error: err instanceof Error ? err.message : String(err),
    });
    // RFC 7517: JWKS endpoints should never 5xx — empty keyset
    // signals "no keys configured" rather than "server broken".
    return NextResponse.json({ keys: [] });
  }
}
