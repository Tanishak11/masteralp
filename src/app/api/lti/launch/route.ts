/**
 * Phase 17 — LTI 1.3 launch handler.
 *
 * Platform POSTs `id_token` (a JWT) + `state`. We verify state
 * against the cookie we set in /login, verify the JWT against the
 * platform's JWKS, provision User + Course + Enrollment, mint a 60s
 * handoff token, and redirect to NextAuth's signin endpoint to set
 * the session cookie.
 */

import { NextResponse } from "next/server";
import { provisionLtiUser } from "@/lib/integrations/lti/roster";
import { verifyLtiLaunch } from "@/lib/integrations/lti/provider";
import { mintHandoffToken } from "@/lib/integrations/lti/handoff";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  const body = await req.text();
  const params = new URLSearchParams(body);
  const idToken = params.get("id_token");
  const state = params.get("state");
  if (!idToken || !state) {
    return NextResponse.json(
      { error: "Missing id_token or state" },
      { status: 400 },
    );
  }

  // Verify state matches the cookie we set on /login. (Cookie name
  // must match across both routes; SameSite=None requires Secure.)
  const cookieHeader = req.headers.get("cookie") ?? "";
  const cookies = Object.fromEntries(
    cookieHeader.split(";").map((c) => {
      const [k, ...v] = c.trim().split("=");
      return [k, v.join("=")];
    }),
  );
  if (cookies["lti_state"] !== state) {
    logger.warn("LTI launch: state mismatch", {
      provided: state,
      cookieKeys: Object.keys(cookies),
    });
    return NextResponse.json({ error: "State mismatch" }, { status: 400 });
  }

  let verified;
  try {
    verified = await verifyLtiLaunch(idToken);
  } catch (err) {
    logger.warn("LTI launch: JWT verification failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "LTI launch verification failed" },
      { status: 401 },
    );
  }

  let provisioned;
  try {
    provisioned = await provisionLtiUser({
      platformId: verified.platformId,
      universityId: verified.universityId,
      claims: verified.claims,
    });
  } catch (err) {
    logger.error("LTI launch: provisioning failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Provisioning failed" },
      { status: 500 },
    );
  }

  let handoff;
  try {
    handoff = await mintHandoffToken({
      userId: provisioned.userId,
      courseId: provisioned.courseId,
      ltiLaunchId: provisioned.ltiLaunchId,
    });
  } catch (err) {
    logger.error("LTI launch: handoff mint failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Handoff mint failed" },
      { status: 500 },
    );
  }

  // Redirect to NextAuth's lti credentials provider, which verifies
  // the handoff and sets the session cookie. We then bounce to the
  // course (or to /student/dashboard if no course was matched).
  const callbackUrl = provisioned.courseId
    ? `/professor/courses/${provisioned.courseId}`
    : "/student/dashboard";
  const signinUrl = new URL(
    "/api/auth/callback/lti",
    new URL(req.url).origin,
  );
  signinUrl.searchParams.set("token", handoff);
  signinUrl.searchParams.set("callbackUrl", callbackUrl);

  // Clear the state + nonce cookies — single-use.
  const headers = new Headers();
  headers.append("Set-Cookie", "lti_state=; Path=/api/lti; Max-Age=0");
  headers.append("Set-Cookie", "lti_nonce=; Path=/api/lti; Max-Age=0");
  headers.set("Location", signinUrl.toString());
  return new Response(null, { status: 302, headers });
}
