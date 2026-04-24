import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { tooManyRequests } from "@/lib/api-utils";
import { isValidPromoCode } from "@/lib/promo";

/**
 * Apply a pilot promo code at the paywall (POST /api/billing/promo).
 *
 * Unlike the signup-time promo (which is embedded in the /register
 * payload), this endpoint lets an already-registered, still-unpaid user
 * redeem the pilot code without ever touching Stripe.
 *
 * Contract:
 *  - Requires auth.
 *  - Validates the code via the shared `isValidPromoCode` helper (reads
 *    PILOT_PROMO_CODE env). Empty/invalid code → 400.
 *  - On success: flips `paymentStatus` to EXEMPT and, if the user is a
 *    professor still pending approval, auto-approves them (matches the
 *    signup-time promo semantics so the pilot cohort isn't stuck behind
 *    the approval gate).
 *  - Rate-limited per IP to prevent brute-force guessing of the code.
 */
const bodySchema = z.object({
  promoCode: z.string().trim().min(1).max(40),
});

export async function POST(req: Request) {
  try {
    // Generous per-IP rate limit: unlimited use-count for the pilot
    // promo, but still shed clear abuse (100+ attempts/min from one IP
    // is brute-force, not a classroom). Code validity is the real gate
    // — a valid code flips EXEMPT and is done with, an invalid code
    // never escalates into anything dangerous.
    const ip = req.headers.get("x-forwarded-for") || "unknown";
    const { success } = rateLimit(`billing-promo:${ip}`, 100, 60_000);
    if (!success) return tooManyRequests();

    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const { promoCode } = parsed.data;
    if (!isValidPromoCode(promoCode)) {
      return NextResponse.json(
        { error: "That promo code isn't valid." },
        { status: 400 },
      );
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        email: true,
        role: true,
        paymentStatus: true,
        approvalStatus: true,
      },
    });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // If the user is already PAID / EXEMPT there's nothing to do — treat
    // as success so the client can just navigate on.
    if (user.paymentStatus === "PAID" || user.paymentStatus === "EXEMPT") {
      return NextResponse.json({ alreadyActive: true });
    }

    // Match the signup-time promo semantics: a valid promo implies
    // trusted-pilot status, so a promo-redeeming professor auto-approves
    // out of the PENDING queue. Students are auto-approved already.
    const shouldAutoApprove =
      user.role === "PROFESSOR" && user.approvalStatus === "PENDING";

    await db.user.update({
      where: { id: user.id },
      data: {
        paymentStatus: "EXEMPT",
        subscriptionStartedAt: new Date(),
        ...(shouldAutoApprove ? { approvalStatus: "APPROVED" } : {}),
      },
    });

    logger.info("Pilot promo code applied at paywall", {
      userId: user.id,
      email: user.email,
      role: user.role,
      autoApproved: shouldAutoApprove,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    logger.error("billing/promo error", {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
