import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { getCanvasAuthUrl, type LMSConfig } from "@/lib/services/lms";
import { z } from "zod/v4";
import { randomBytes } from "crypto";

const connectSchema = z.object({
  canvasUrl: z.string().url("Must be a valid Canvas URL (e.g. https://school.instructure.com)"),
  clientId: z.string().min(1, "Client ID is required"),
  clientSecret: z.string().min(1, "Client Secret is required"),
  canvasCourseId: z.string().optional(),
});

const tokenSchema = z.object({
  canvasUrl: z.string().url(),
  accessToken: z.string().min(1, "API token is required"),
  canvasCourseId: z.string().optional(),
});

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

  const body = await req.json();

  if (body.mode === "token") {
    const parsed = tokenSchema.safeParse(body);
    if (!parsed.success) {
      return apiError(parsed.error.issues.map((i) => i.message).join(", "), 422);
    }

    const config: LMSConfig = {
      canvasUrl: parsed.data.canvasUrl,
      clientId: "",
      clientSecret: "",
      accessToken: parsed.data.accessToken,
      canvasCourseId: parsed.data.canvasCourseId,
    };

    const existing = await db.integration.findFirst({
      where: { orgId: user.universityId, type: "LMS_CANVAS" },
    });

    if (existing) {
      await db.integration.update({
        where: { id: existing.id },
        data: {
          config: JSON.parse(JSON.stringify(config)),
          status: "CONNECTED",
        },
      });
    } else {
      await db.integration.create({
        data: {
          orgId: user.universityId,
          type: "LMS_CANVAS",
          name: "Canvas LMS",
          config: JSON.parse(JSON.stringify(config)),
          status: "CONNECTED",
        },
      });
    }

    return NextResponse.json({ connected: true, mode: "token" });
  }

  const parsed = connectSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues.map((i) => i.message).join(", "), 422);
  }

  const config: LMSConfig = {
    canvasUrl: parsed.data.canvasUrl,
    clientId: parsed.data.clientId,
    clientSecret: parsed.data.clientSecret,
    canvasCourseId: parsed.data.canvasCourseId,
  };

  const existing = await db.integration.findFirst({
    where: { orgId: user.universityId, type: "LMS_CANVAS" },
  });

  if (existing) {
    await db.integration.update({
      where: { id: existing.id },
      data: {
        config: JSON.parse(JSON.stringify(config)),
        status: "PENDING",
      },
    });
  } else {
    await db.integration.create({
      data: {
        orgId: user.universityId,
        type: "LMS_CANVAS",
        name: "Canvas LMS",
        config: JSON.parse(JSON.stringify(config)),
        status: "PENDING",
      },
    });
  }

  const state = randomBytes(32).toString("hex");
  const origin = new URL(req.url).origin;
  const redirectUri = `${origin}/api/integrations/lms/callback`;
  const authUrl = getCanvasAuthUrl(config, redirectUri, state);

  return NextResponse.json({ authUrl, state });
}

export async function GET() {
  const authResult = await requireAuth("PROFESSOR", "UNIVERSITY_ADMIN");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { universityId: true },
  });

  if (!user?.universityId) {
    return NextResponse.json({ connected: false });
  }

  const integration = await db.integration.findFirst({
    where: { orgId: user.universityId, type: "LMS_CANVAS" },
    include: {
      syncJobs: { orderBy: { startedAt: "desc" }, take: 5 },
    },
  });

  if (!integration) {
    return NextResponse.json({ connected: false });
  }

  const config = integration.config as unknown as LMSConfig;

  return NextResponse.json({
    connected: integration.status === "CONNECTED",
    status: integration.status,
    canvasUrl: config.canvasUrl,
    canvasCourseId: config.canvasCourseId,
    lastSyncAt: integration.lastSyncAt,
    recentSyncs: integration.syncJobs.map((j) => ({
      id: j.id,
      type: j.type,
      status: j.status,
      startedAt: j.startedAt,
      completedAt: j.completedAt,
    })),
  });
}
