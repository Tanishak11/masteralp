import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { recordTutorMessageRating } from "@/lib/services/materials-growth";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  messageId: z.string().min(1),
  isHelpful: z.boolean(),
});

/**
 * Phase 25 — POST /api/mastery-path/tutor/rating
 *
 * Per-(student, message) thumbs up/down. Idempotent: repeating the same
 * rating is a no-op; flipping it updates the existing row. Returns the
 * new helpful count plus whether the threshold trip just enqueued a
 * MaterialCandidate.
 */
export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Bad request", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  try {
    const result = await recordTutorMessageRating({
      messageId: parsed.data.messageId,
      studentId: userId,
      isHelpful: parsed.data.isHelpful,
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = message.includes("not found") ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
