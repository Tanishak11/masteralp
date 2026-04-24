/**
 * Promo code validation shared between /api/auth/register (signup-time
 * promo) and /api/billing/promo (apply-a-code-on-paywall promo).
 *
 * Contract:
 *  - Code read from `PILOT_PROMO_CODE` env var.
 *  - Empty / unset env → feature disabled, nothing is ever valid.
 *  - Case-insensitive compare on both sides so "monkey", "MONKEY", and
 *    "Monkey" all match.
 */
export function isValidPromoCode(supplied: string | undefined): boolean {
  if (!supplied) return false;
  const expected = process.env.PILOT_PROMO_CODE?.trim();
  if (!expected) return false;
  return supplied.trim().toUpperCase() === expected.toUpperCase();
}
