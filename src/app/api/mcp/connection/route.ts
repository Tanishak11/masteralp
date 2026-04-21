import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { generateApiKey } from "@/lib/api-key";
import { logger } from "@/lib/logger";

const MCP_TOOLS = [
  { name: "get_course_overview", description: "Course info, student count, and average scores" },
  { name: "get_student_mastery", description: "Per-concept mastery levels for a student in a course" },
  { name: "get_assessment_results", description: "Score distributions, pass rates, and question-level stats" },
  { name: "get_at_risk_students", description: "Identify students needing intervention based on scores" },
  { name: "search_content", description: "Search across courses and assessments by keyword" },
];

function getEndpointUrl(req: Request) {
  const url = new URL(req.url);
  return `${url.origin}/api/mcp`;
}

async function findMcpIntegration(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { universityId: true },
  });
  if (!user?.universityId) return null;

  return db.integration.findFirst({
    where: {
      orgId: user.universityId,
      type: "MCP_SERVER",
    },
  });
}

export async function GET(req: Request) {
  const authResult = await requireAuth("PROFESSOR", "UNIVERSITY_ADMIN");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const integration = await findMcpIntegration(userId);
  const config = (integration?.config ?? {}) as Record<string, unknown>;

  return NextResponse.json({
    apiKey: config.apiKey ?? null,
    endpointUrl: getEndpointUrl(req),
    tools: MCP_TOOLS,
    connected: integration?.status === "CONNECTED",
  });
}

export async function POST(req: Request) {
  const authResult = await requireAuth("PROFESSOR", "UNIVERSITY_ADMIN");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { universityId: true },
  });

  if (!user?.universityId) {
    return apiError("No university associated with your account", 400);
  }

  try {
    await req.json();
  } catch {
    // no body is fine for initial creation
  }

  const apiKey = generateApiKey();
  const existing = await findMcpIntegration(userId);

  if (existing) {
    await db.integration.update({
      where: { id: existing.id },
      data: {
        config: { apiKey },
        status: "CONNECTED",
      },
    });
    logger.info("MCP API key regenerated", { userId, integrationId: existing.id });
  } else {
    await db.integration.create({
      data: {
        orgId: user.universityId,
        type: "MCP_SERVER",
        name: "MasterAlp MCP Server",
        config: { apiKey },
        status: "CONNECTED",
      },
    });
    logger.info("MCP connection created", { userId });
  }

  return NextResponse.json({
    apiKey,
    endpointUrl: getEndpointUrl(req),
    tools: MCP_TOOLS,
    connected: true,
  });
}

export async function DELETE() {
  const authResult = await requireAuth("PROFESSOR", "UNIVERSITY_ADMIN");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const integration = await findMcpIntegration(userId);
  if (!integration) {
    return apiError("No MCP connection found", 404);
  }

  await db.integration.update({
    where: { id: integration.id },
    data: {
      status: "DISABLED",
      config: {},
    },
  });

  logger.info("MCP connection revoked", { userId, integrationId: integration.id });
  return NextResponse.json({ success: true });
}
