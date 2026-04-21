import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { apiError, requireAuth, isErrorResponse } from "@/lib/api-utils";
import { stripe, priceIdForRole } from "@/lib/stripe";

/**
 * POST /api/stripe/checkout
 *
 * Creates a Stripe Checkout session for the authed user's role, creating
 * a Stripe Customer first if needed. Returns `{ url }` — the client is
 * expected to redirect the browser to that URL.
 *
 * No card data ever touches this server — Checkout is the hosted flow.
 */
export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) return apiError("User not found", 404);

  if (user.paymentStatus === "PAID" || user.paymentStatus === "EXEMPT") {
    return apiError("Already subscribed", 409);
  }
  if (user.role === "UNIVERSITY_ADMIN" || user.role === "TEACHING_ASSISTANT") {
    return apiError("This role does not subscribe", 400);
  }

  try {
    // Ensure we have a Stripe Customer for this user — reused across sessions.
    let stripeCustomerId = user.stripeCustomerId;
    if (!stripeCustomerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: user.name,
        metadata: { userId: user.id },
      });
      stripeCustomerId = customer.id;
      await db.user.update({
        where: { id: user.id },
        data: { stripeCustomerId },
      });
    }

    const origin =
      req.headers.get("origin") ??
      process.env.NEXTAUTH_URL ??
      "http://localhost:3000";

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: stripeCustomerId,
      line_items: [{ price: priceIdForRole(user.role), quantity: 1 }],
      success_url: `${origin}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/billing`,
      allow_promotion_codes: true,
      metadata: { userId: user.id },
      subscription_data: {
        metadata: { userId: user.id },
      },
    });

    if (!session.url) {
      throw new Error("Stripe did not return a Checkout URL.");
    }

    logger.info("Stripe checkout session created", {
      userId: user.id,
      sessionId: session.id,
    });
    return NextResponse.json({ url: session.url });
  } catch (err) {
    logger.error("Stripe checkout failed", {
      userId,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError(
      err instanceof Error ? err.message : "Checkout creation failed",
      500,
    );
  }
}
