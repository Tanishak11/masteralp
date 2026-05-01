import { logger } from "@/lib/logger";
import type { NotificationStream, NotificationDispatchResult } from "./email";

/**
 * UX Wave 6 — SMS channel (UI-stub).
 *
 * Per the W6 scoping decision, SMS ships as a UI stub: preference
 * toggles render with "Coming soon" microcopy and the JSON slot is
 * reserved, but no Twilio account is provisioned yet. This module
 * provides the call-site shape so we can wire it for real later
 * without changing call sites.
 *
 * Returns `{ skipped: true, reason: "twilio-not-provisioned" }`.
 */

export interface NudgeSmsParams {
  userId: string;
  stream: NotificationStream;
  body: string;
  /** E.164 destination number. */
  to?: string;
}

export async function sendNudgeSms(
  params: NudgeSmsParams,
): Promise<NotificationDispatchResult> {
  logger.debug("sms stub: dispatch suppressed", {
    userId: params.userId,
    stream: params.stream,
  });
  return { skipped: true, reason: "twilio-not-provisioned" };
}
