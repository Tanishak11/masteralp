import { getAIProvider } from "@/lib/ai/provider";
import { logger } from "@/lib/logger";
import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const rl = rateLimit(`practice:${userId}`, 20, 60_000);
  if (!rl.success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const body = await req.json();
  const { conceptName, difficulty = "MEDIUM", count = 3 } = body;

  if (!conceptName) {
    return NextResponse.json(
      { error: "conceptName is required" },
      { status: 400 }
    );
  }

  try {
    const ai = getAIProvider();
    const questions = await ai.generatePracticeQuestions({
      conceptName,
      difficulty,
      count: Math.min(count, 10),
    });

    return NextResponse.json({ questions });
  } catch (err) {
    logger.error("Practice question generation failed", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to generate questions" },
      { status: 500 }
    );
  }
}
