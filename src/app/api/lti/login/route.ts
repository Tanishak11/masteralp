/**
 * Phase 17 — LTI 1.3 OIDC login init.
 *
 * Platform calls us first with `iss`, `login_hint`, `lti_message_hint`,
 * `target_link_uri`, `client_id`. We respond with a 302 to the
 * platform's `authLoginUrl` carrying our state + nonce so the
 * subsequent JWT can be CSRF-checked at /launch.
 *
 * Both GET (most platforms) and POST (some) are accepted per spec.
 */

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { randomBytes } from "node:crypto";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

interface LoginParams {
  iss: string;
  login_hint: string;
  lti_message_hint?: string;
  target_link_uri: string;
  client_id?: string;
}

async function handle(req: Request): Promise<Response> {
  const params = await readParams(req);
  if (!params.iss || !params.login_hint || !params.target_link_uri) {
    return NextResponse.json(
      { error: "Missing required LTI login params" },
      { status: 400 },
    );
  }

  // Resolve the platform — needed to redirect to its auth URL.
  let platform: Awaited<ReturnType<typeof db.ltiPlatform.findFirst>> | null = null;
  if (params.client_id) {
    platform = await db.ltiPlatform.findUnique({
      where: { issuer_clientId: { issuer: params.iss, clientId: params.client_id } },
    });
  } else {
    // Some platforms omit client_id at login init. Match by issuer
    // alone if exactly one platform is registered for this issuer.
    const candidates = await db.ltiPlatform.findMany({
      where: { issuer: params.iss },
      take: 2,
    });
    if (candidates.length === 1) platform = candidates[0];
  }
  if (!platform) {
    logger.warn("LTI login: unknown platform", { iss: params.iss });
    return NextResponse.json(
      { error: "Unknown LTI platform" },
      { status: 403 },
    );
  }

  const state = randomBytes(24).toString("base64url");
  const nonce = randomBytes(24).toString("base64url");

  // Stash state + nonce server-side. V1 uses a httpOnly cookie that
  // /launch verifies. Production setups with multiple instances
  // behind a load balancer can swap this for a Redis-backed store
  // without changing the wire format.
  const headers = new Headers();
  const stateCookie = `lti_state=${state}; Path=/api/lti; Max-Age=300; HttpOnly; SameSite=None; Secure`;
  const nonceCookie = `lti_nonce=${nonce}; Path=/api/lti; Max-Age=300; HttpOnly; SameSite=None; Secure`;
  headers.append("Set-Cookie", stateCookie);
  headers.append("Set-Cookie", nonceCookie);

  const authUrl = new URL(platform.authLoginUrl);
  authUrl.searchParams.set("scope", "openid");
  authUrl.searchParams.set("response_type", "id_token");
  authUrl.searchParams.set("response_mode", "form_post");
  authUrl.searchParams.set("prompt", "none");
  authUrl.searchParams.set("client_id", platform.clientId);
  authUrl.searchParams.set("redirect_uri", params.target_link_uri);
  authUrl.searchParams.set("login_hint", params.login_hint);
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("nonce", nonce);
  if (params.lti_message_hint) {
    authUrl.searchParams.set("lti_message_hint", params.lti_message_hint);
  }

  headers.set("Location", authUrl.toString());
  return new Response(null, { status: 302, headers });
}

async function readParams(req: Request): Promise<LoginParams> {
  if (req.method === "GET") {
    const url = new URL(req.url);
    return Object.fromEntries(url.searchParams.entries()) as unknown as LoginParams;
  }
  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("application/x-www-form-urlencoded")) {
    const text = await req.text();
    return Object.fromEntries(
      new URLSearchParams(text).entries(),
    ) as unknown as LoginParams;
  }
  if (ct.includes("application/json")) {
    return (await req.json()) as LoginParams;
  }
  return {} as LoginParams;
}

export const GET = handle;
export const POST = handle;
