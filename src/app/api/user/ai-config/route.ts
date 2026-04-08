import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { z } from "zod/v4";

const aiConfigSchema = z.object({
  provider: z.enum(["gemini", "openai", "anthropic", "fallback"]),
  model: z.string().min(1),
  apiKey: z.string().optional(),
});

export async function PUT(req: Request) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("Invalid request body", 400);
  }

  const parsed = aiConfigSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("Invalid AI configuration", 422);
  }

  const { provider, model, apiKey } = parsed.data;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { preferences: true },
  });

  const existing = (user?.preferences as Record<string, unknown>) ?? {};

  await db.user.update({
    where: { id: userId },
    data: {
      preferences: {
        ...existing,
        aiProvider: provider,
        aiModel: model,
        ...(apiKey ? { aiApiKey: apiKey } : {}),
      },
    },
  });

  return NextResponse.json({ success: true });
}

export async function GET() {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { preferences: true },
  });

  const prefs = (user?.preferences as Record<string, unknown>) ?? {};

  return NextResponse.json({
    provider: prefs.aiProvider ?? "fallback",
    model: prefs.aiModel ?? "template",
    hasApiKey: !!prefs.aiApiKey,
  });
}
