/**
 * Phase 16 — GET /api/verify/[credentialId]
 *
 * Public verifier API. No auth. Returns the verification result + a
 * public-safe credential view. Logs the verification (privacy-safe
 * ip hash).
 *
 * Used both by external programmatic verifiers and by the
 * `/verify/[credentialId]` page for the live UI render.
 */

import { NextResponse } from "next/server";
import {
  recordVerificationLog,
  verifyCredential,
} from "@/lib/services/credentials/verifier";

export const dynamic = "force-dynamic";

function clientIp(req: Request): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    req.headers.get("cf-connecting-ip") ||
    "unknown"
  );
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ credentialId: string }> },
) {
  const { credentialId } = await params;
  const result = await verifyCredential(credentialId);

  // Record the verification regardless of outcome — verifier-page traffic
  // is interesting telemetry even when the credential is bogus.
  void recordVerificationLog({
    credentialId,
    ip: clientIp(req),
    userAgent: req.headers.get("user-agent") ?? null,
  });

  return NextResponse.json(result, {
    status: result.credential ? 200 : 404,
  });
}
