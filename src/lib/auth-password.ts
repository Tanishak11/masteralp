import { z } from "zod/v4";

/**
 * Centralized password policy (audit 2026-05, P2-1 / P2-2).
 *
 * Two values that previously lived inline at every call site:
 *
 *   - `BCRYPT_COST` — bumped from 12 to 13. ~100ms per hash on
 *     2025-class hardware, doubling the work factor of the previous
 *     value. Re-hashes happen at register and reset time only, so
 *     latency cost is bounded.
 *
 *   - `passwordSchema` — minimum 12 chars, with at least one upper,
 *     one digit, one symbol. Replaces the prior 8-character minimum
 *     with no complexity requirement, which accepted "password1" and
 *     "Passpass". Length is the dominant factor — prefer 12 plain
 *     to 8 with rules — but rules add a useful guardrail against the
 *     most obvious dictionary fillers.
 */

export const BCRYPT_COST = 13;

export const passwordSchema = z
  .string()
  .min(12, "Password must be at least 12 characters")
  .max(72, "Password must be 72 characters or fewer")
  .refine((p) => /[A-Z]/.test(p), {
    message: "Password must include at least one uppercase letter",
  })
  .refine((p) => /[a-z]/.test(p), {
    message: "Password must include at least one lowercase letter",
  })
  .refine((p) => /[0-9]/.test(p), {
    message: "Password must include at least one number",
  })
  .refine((p) => /[^A-Za-z0-9]/.test(p), {
    message: "Password must include at least one symbol",
  });
