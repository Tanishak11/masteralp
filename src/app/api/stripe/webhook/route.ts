import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

// Node runtime — we need the raw request body for signature verification.
// The Edge runtime can't reliably do this with the Stripe SDK.
export const runtime = "nodejs";
// Opt out of route-segment caching for webhooks.
export const dynamic = "force-dynamic";

/**
 * POST /api/stripe/webhook
 *
 * Stripe → MasterAlp webhook. No auth (Stripe is the caller); verified via the
 * `stripe-signature` header + STRIPE_WEBHOOK_SECRET.
 *
 * Idempotency: we identify users by stripeCustomerId and write the same
 * terminal status repeatedly without side effects, so re-delivery of
 * events is safe without a dedupe table.
 */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    logger.error("Stripe webhook hit but STRIPE_WEBHOOK_SECRET is not set");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing stripe-signature header" }, { status: 400 });
  }

  const rawBody = await req.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, secret);
  } catch (err) {
    logger.warn("Stripe webhook signature verification failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        await handleCheckoutCompleted(session);
        break;
      }
      case "customer.subscription.updated":
      case "customer.subscription.created": {
        const sub = event.data.object as Stripe.Subscription;
        await handleSubscriptionUpdated(sub);
        break;
      }
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        await handleSubscriptionDeleted(sub);
        break;
      }
      case "invoice.payment_failed": {
        // Authoritative status will follow via subscription.updated.
        // Just log here for observability.
        const invoice = event.data.object as Stripe.Invoice;
        logger.warn("Stripe payment failed", {
          customerId: typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id,
          invoiceId: invoice.id,
        });
        break;
      }
      default:
        // Accept the event (so Stripe doesn't retry) but don't act on it.
        break;
    }
  } catch (err) {
    // Act-errors: respond 500 so Stripe retries.
    logger.error("Stripe webhook handler error", {
      eventType: event.type,
      eventId: event.id,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ error: "Handler failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}

async function findUserByStripeCustomerOrMeta(
  customerId: string | null | undefined,
  metadataUserId: string | null | undefined,
): Promise<string | null> {
  if (metadataUserId) {
    const byMeta = await db.user.findUnique({ where: { id: metadataUserId } });
    if (byMeta) return byMeta.id;
  }
  if (customerId) {
    const byCustomer = await db.user.findUnique({ where: { stripeCustomerId: customerId } });
    if (byCustomer) return byCustomer.id;
  }
  return null;
}

async function handleCheckoutCompleted(session: Stripe.Checkout.Session) {
  const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id ?? null;
  const subscriptionId =
    typeof session.subscription === "string" ? session.subscription : session.subscription?.id ?? null;
  const metaUserId = session.metadata?.userId ?? null;

  const userId = await findUserByStripeCustomerOrMeta(customerId, metaUserId);
  if (!userId) {
    logger.warn("Stripe webhook: no user matched checkout.session", {
      sessionId: session.id,
      customerId,
      metaUserId,
    });
    return;
  }

  await db.user.update({
    where: { id: userId },
    data: {
      paymentStatus: "PAID",
      stripeCustomerId: customerId ?? undefined,
      stripeSubscriptionId: subscriptionId ?? undefined,
      subscriptionStartedAt: new Date(),
    },
  });
  logger.info("Stripe: user activated (checkout.session.completed)", { userId });
}

async function handleSubscriptionUpdated(sub: Stripe.Subscription) {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const metaUserId = sub.metadata?.userId ?? null;
  const userId = await findUserByStripeCustomerOrMeta(customerId, metaUserId);
  if (!userId) {
    logger.warn("Stripe webhook: no user matched subscription.updated", {
      subId: sub.id,
      customerId,
    });
    return;
  }

  // Map Stripe subscription.status → our PaymentStatus.
  const status = sub.status;
  let nextStatus: "PAID" | "CANCELLED" | null = null;
  if (status === "active" || status === "trialing") nextStatus = "PAID";
  else if (status === "canceled" || status === "unpaid" || status === "past_due" || status === "incomplete_expired")
    nextStatus = "CANCELLED";
  // `incomplete` = payment authorizing; don't change status yet.

  if (!nextStatus) return;

  await db.user.update({
    where: { id: userId },
    data: {
      paymentStatus: nextStatus,
      stripeSubscriptionId: sub.id,
      ...(nextStatus === "PAID" && {
        subscriptionStartedAt: new Date(sub.start_date ? sub.start_date * 1000 : Date.now()),
      }),
    },
  });
  logger.info(`Stripe: user → ${nextStatus} via subscription.updated`, { userId, stripeStatus: status });
}

async function handleSubscriptionDeleted(sub: Stripe.Subscription) {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const metaUserId = sub.metadata?.userId ?? null;
  const userId = await findUserByStripeCustomerOrMeta(customerId, metaUserId);
  if (!userId) {
    logger.warn("Stripe webhook: no user matched subscription.deleted", { subId: sub.id });
    return;
  }
  await db.user.update({
    where: { id: userId },
    data: { paymentStatus: "CANCELLED" },
  });
  logger.info("Stripe: user → CANCELLED via subscription.deleted", { userId });
}
