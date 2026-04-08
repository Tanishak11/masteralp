import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { exchangeCanvasCode, type LMSConfig } from "@/lib/services/lms";
import { logger } from "@/lib/logger";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");

  if (error || !code) {
    logger.warn("Canvas OAuth callback error", { error, userId: session.user.id });
    return NextResponse.redirect(
      new URL("/admin/integrations?lms_error=auth_failed", req.url)
    );
  }

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { universityId: true },
  });

  if (!user?.universityId) {
    return NextResponse.redirect(
      new URL("/admin/integrations?lms_error=no_university", req.url)
    );
  }

  const integration = await db.integration.findFirst({
    where: { orgId: user.universityId, type: "LMS_CANVAS" },
  });

  if (!integration) {
    return NextResponse.redirect(
      new URL("/admin/integrations?lms_error=no_integration", req.url)
    );
  }

  const config = integration.config as unknown as LMSConfig;

  try {
    const origin = url.origin;
    const redirectUri = `${origin}/api/integrations/lms/callback`;
    const tokens = await exchangeCanvasCode(config, code, redirectUri);

    const updatedConfig: LMSConfig = {
      ...config,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      tokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    };

    await db.integration.update({
      where: { id: integration.id },
      data: {
        config: JSON.parse(JSON.stringify(updatedConfig)),
        status: "CONNECTED",
      },
    });

    logger.info("Canvas LMS connected via OAuth", {
      userId: session.user.id,
      integrationId: integration.id,
    });

    return NextResponse.redirect(
      new URL("/admin/integrations?lms_connected=true", req.url)
    );
  } catch (err) {
    logger.error("Canvas OAuth token exchange failed", {
      error: err instanceof Error ? err.message : String(err),
      userId: session.user.id,
    });

    return NextResponse.redirect(
      new URL("/admin/integrations?lms_error=token_exchange", req.url)
    );
  }
}
