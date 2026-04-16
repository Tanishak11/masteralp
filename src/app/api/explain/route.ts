import { getAIProvider } from "@/lib/ai/provider";
import { rateLimit } from "@/lib/rate-limit";
import { NextResponse } from "next/server";
import {
  requireAuth,
  isErrorResponse,
  parseBody,
  tooManyRequests,
  apiError,
} from "@/lib/api-utils";
import { explainRequestSchema } from "@/lib/validations";
import { trackExplanationView } from "@/lib/services/events";

export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId, session } = authResult;

  const rl = rateLimit(`explain:${userId}`, 20, 60_000);
  if (!rl.success) return tooManyRequests();

  const parsed = await parseBody(req, explainRequestSchema);
  if (parsed instanceof NextResponse) return parsed;

  try {
    const provider = getAIProvider();
    const explanation = await provider.generateExplanation({
      conceptName: parsed.concept,
      percentage: 50,
      isCorrect: false,
      confidence: "LOW",
    });

    if (session.user.role === "STUDENT") {
      trackExplanationView({ userId, source: "study-plan" });
    }

    return NextResponse.json({ explanation });
  } catch {
    return apiError("Failed to generate explanation", 500);
  }
}
