import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import {
  getStudentTone,
  setStudentTone,
  TONE_OPTIONS,
} from "@/lib/services/emotional-tone";
import type { EmotionalTonePreference } from "@/generated/prisma/client";

/**
 * /api/student/emotional-tone — Phase 22 (Pillar 8) P-tone/1.
 *
 * GET   — Returns the student's current preference (defaulting to
 *         WARM when no row exists).
 * PATCH — Body: { preference: "DIRECT" | "WARM" | "COACH" | "QUIET" }.
 *         Upserts the EmotionalToneSetting row. Validates that the
 *         enum value is one of the four allowed tones.
 */

const ALLOWED: ReadonlySet<string> = new Set(TONE_OPTIONS.map((o) => o.value));

export async function GET() {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const preference = await getStudentTone(userId);
  return NextResponse.json({ preference });
}

type PatchBody = { preference?: string };

export async function PATCH(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  let body: PatchBody;
  try {
    body = (await req.json()) as PatchBody;
  } catch {
    return NextResponse.json(
      { ok: false, reason: "invalid_body" },
      { status: 400 },
    );
  }

  const next = body.preference;
  if (!next || !ALLOWED.has(next)) {
    return NextResponse.json(
      { ok: false, reason: "invalid_preference" },
      { status: 400 },
    );
  }

  const result = await setStudentTone(userId, next as EmotionalTonePreference);
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, reason: result.reason },
      { status: 500 },
    );
  }
  return NextResponse.json({ ok: true, preference: next });
}
