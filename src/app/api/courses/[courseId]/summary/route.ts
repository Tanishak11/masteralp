import { getAIProvider } from "@/lib/ai/provider";
import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const rl = rateLimit(`ai-summary:${userId}`, 10, 60_000);
  if (!rl.success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const body = await req.json();
  const {
    courseName,
    studentCount,
    avgScore,
    misconceptionConcepts,
    weakTopics,
    atRiskStudentCount,
  } = body;

  const ai = getAIProvider();
  const summary = await ai.generateTeacherSummary({
    courseName: courseName ?? "Course",
    studentCount: studentCount ?? 0,
    avgScore: avgScore ?? 0,
    misconceptionConcepts: misconceptionConcepts ?? [],
    weakTopics: weakTopics ?? [],
    atRiskStudentCount: atRiskStudentCount ?? 0,
  });

  return NextResponse.json({ summary });
}
