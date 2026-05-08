import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import {
  abortAdaptiveTest,
  submitAnswer,
} from "@/lib/services/adaptive-test";

export const dynamic = "force-dynamic";

const answerBodySchema = z.object({
  questionId: z.string().min(1),
  optionIndex: z.number().int().min(0),
});

const abortBodySchema = z.object({ action: z.literal("abort") });

export async function POST(
  req: Request,
  { params }: { params: Promise<{ testId: string }> },
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { testId } = await params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Abort path: lightweight action, no question grading.
  const abortParsed = abortBodySchema.safeParse(body);
  if (abortParsed.success) {
    await abortAdaptiveTest(testId, userId);
    return NextResponse.json({ ok: true, status: "ABORTED" });
  }

  const parsed = answerBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Bad request", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  try {
    const result = await submitAnswer({
      testId,
      studentId: userId,
      questionId: parsed.data.questionId,
      optionIndex: parsed.data.optionIndex,
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status =
      message.startsWith("Forbidden") ? 403 : message.includes("not found") ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
