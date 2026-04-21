import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";

interface ApiKeyResult {
  userId: string;
  role: string;
}

/**
 * Validates an API key from the Authorization header.
 * API keys are stored as Integration records with type CUSTOM_API.
 *
 * Usage in API routes:
 *   const auth = await validateApiKey(req);
 *   if (auth instanceof NextResponse) return auth;
 *   // auth.userId, auth.role available
 */
export async function validateApiKey(
  req: Request
): Promise<ApiKeyResult | NextResponse> {
  const authHeader = req.headers.get("authorization");

  if (!authHeader?.startsWith("Bearer masteralp_")) {
    return NextResponse.json({ error: "Invalid API key format" }, { status: 401 });
  }

  const apiKey = authHeader.slice(7);

  try {
    const integration = await db.integration.findFirst({
      where: {
        type: "CUSTOM_API",
        status: "CONNECTED",
        config: {
          path: ["apiKey"],
          equals: apiKey,
        },
      },
      select: {
        id: true,
        organization: {
          select: {
            users: {
              where: { role: "UNIVERSITY_ADMIN" },
              select: { id: true, role: true },
              take: 1,
            },
          },
        },
      },
    });

    if (!integration || integration.organization.users.length === 0) {
      return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
    }

    const user = integration.organization.users[0];

    logger.info("API key authenticated", {
      integrationId: integration.id,
      userId: user.id,
    });

    return { userId: user.id, role: user.role };
  } catch (err) {
    logger.error("API key validation failed", { error: String(err) });
    return NextResponse.json({ error: "Authentication error" }, { status: 500 });
  }
}

/**
 * Generates a new API key string.
 */
export function generateApiKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `masteralp_${hex}`;
}
