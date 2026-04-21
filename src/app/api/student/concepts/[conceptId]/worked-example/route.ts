import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { getOrCreateWorkedExample } from "@/lib/services/worked-example-generator";

// GET  /api/student/concepts/[conceptId]/worked-example — returns cached or generates
// POST /api/student/concepts/[conceptId]/worked-example — forces regeneration

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ conceptId: string }> },
) {
  return handle(params, false);
}

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ conceptId: string }> },
) {
  return handle(params, true);
}

async function handle(
  paramsPromise: Promise<{ conceptId: string }>,
  force: boolean,
): Promise<Response> {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { conceptId } = await paramsPromise;

  try {
    const example = await getOrCreateWorkedExample(userId, conceptId, force);
    return NextResponse.json(example);
  } catch (err) {
    logger.error("Worked example error", {
      conceptId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Could not generate a worked example." },
      { status: 500 },
    );
  }
}
