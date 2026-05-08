/**
 * Phase 16 — POST /api/student/credentials/issue
 *
 * Body: `{ universalConceptId }`. Issues a credential for the calling
 * student if eligible. Idempotent on (studentId, universalConceptId,
 * level) — re-requesting the same level returns the existing row with
 * `alreadyIssued: true`.
 *
 * Returns 400 with the eligibility reason when ineligible (UI shows it
 * as the disabled-button tooltip).
 */

import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { issueCredential } from "@/lib/services/credentials/issuer";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  universalConceptId: z.string(),
});

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid body", details: parsed.error.issues },
      { status: 400 },
    );
  }

  try {
    const result = await issueCredential({
      studentId: session.user.id,
      universalConceptId: parsed.data.universalConceptId,
    });
    return NextResponse.json(result, {
      status: result.alreadyIssued ? 200 : 201,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Eligibility-failure messages get 400; key/sign failures get 500.
    const status =
      /not eligible|pKnown|evidence|rollup|contributing/i.test(msg) &&
      !/CREDENTIAL_SIGNING_KEY/i.test(msg)
        ? 400
        : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
