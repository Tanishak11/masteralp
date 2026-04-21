import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { apiError, requireAuth, isErrorResponse } from "@/lib/api-utils";
import { stripe } from "@/lib/stripe";

/**
 * POST /api/stripe/portal
 *
 * Creates a Stripe Customer Portal session so the user can manage their
 * subscription (cancel, update payment method, view invoices). Returns
 * `{ url }` — client redirects.
 *
 * Users without a Stripe Customer ID can't access the portal.
 */
export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { stripeCustomerId: true },
  });
  if (!user?.stripeCustomerId) {
    return apiError("No Stripe customer yet — subscribe first.", 400);
  }

  const origin =
    req.headers.get("origin") ??
    process.env.NEXTAUTH_URL ??
    "http://localhost:3000";

  try {
    const session = await stripe.billingPortal.sessions.create({
      customer: user.stripeCustomerId,
      return_url: `${origin}/billing`,
    });
    return NextResponse.json({ url: session.url });
  } catch (err) {
    logger.error("Stripe portal session failed", {
      userId,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError(
      err instanceof Error ? err.message : "Could not open the billing portal",
      500,
    );
  }
}
