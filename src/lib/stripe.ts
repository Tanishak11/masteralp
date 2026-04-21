import Stripe from "stripe";
import type { UserRole } from "@/generated/prisma/client";

/**
 * Lazy Stripe client — defers construction until first access so importing
 * this module during build-time page data collection doesn't fail when
 * STRIPE_SECRET_KEY isn't set (e.g. in certain CI envs).
 *
 * Mirrors the pattern from [src/lib/db.ts].
 */
let _stripe: Stripe | null = null;

function getStripe(): Stripe {
  if (_stripe) return _stripe;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error(
      "STRIPE_SECRET_KEY is required. Set it in .env (use a sk_test_... key for dev).",
    );
  }
  // No explicit apiVersion — use whatever the installed SDK (v22) pins to.
  _stripe = new Stripe(key);
  return _stripe;
}

export const stripe = new Proxy({} as Stripe, {
  get(_target, prop) {
    const client = getStripe();
    return (client as unknown as Record<string | symbol, unknown>)[prop];
  },
});

/**
 * Return the Stripe Price ID for a given user role. Students and professors
 * can have different prices; set the same env value on both to charge one tier.
 * TA and admin roles don't pay — they bypass the paywall elsewhere.
 */
export function priceIdForRole(role: UserRole): string {
  if (role === "STUDENT") {
    const id = process.env.STRIPE_STUDENT_PRICE_ID;
    if (!id) throw new Error("STRIPE_STUDENT_PRICE_ID is not set.");
    return id;
  }
  if (role === "PROFESSOR") {
    const id = process.env.STRIPE_PROFESSOR_PRICE_ID;
    if (!id) throw new Error("STRIPE_PROFESSOR_PRICE_ID is not set.");
    return id;
  }
  // TEACHING_ASSISTANT or UNIVERSITY_ADMIN should never reach Checkout —
  // they're exempted at the enforcement layer.
  throw new Error(`No Stripe price configured for role ${role}.`);
}

/**
 * Returns true if this email belongs to a domain in DEMO_EMAIL_DOMAINS
 * (comma-separated). Used to auto-grant EXEMPT status at registration so
 * the seeded demo accounts never hit the paywall.
 */
export function isDemoEmail(email: string): boolean {
  const raw = process.env.DEMO_EMAIL_DOMAINS;
  if (!raw) return false;
  const domains = raw
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  if (domains.length === 0) return false;
  const [, domain] = email.toLowerCase().split("@");
  if (!domain) return false;
  return domains.includes(domain);
}
