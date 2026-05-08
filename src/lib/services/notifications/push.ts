import { logger } from "@/lib/logger";
import type { NotificationStream, NotificationDispatchResult } from "./email";

/**
 * UX Wave 6 — Web push channel (UI-stub).
 *
 * Per the W6 scoping decision, push ships as a UI stub: preference
 * toggles render with "Coming soon" microcopy. The service worker
 * already has a placeholder push event listener (added in J).
 *
 * The wiring needed to flip this on:
 *  - VAPID keypair (env: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_CONTACT_EMAIL)
 *  - PushSubscription model (or User.pushSubscription Json field)
 *  - /api/student/push/subscribe endpoint
 *  - Replace `sendNudgePush` body with `web-push` package call
 */

export interface NudgePushParams {
  userId: string;
  stream: NotificationStream;
  title: string;
  body: string;
  url?: string;
}

export async function sendNudgePush(
  params: NudgePushParams,
): Promise<NotificationDispatchResult> {
  logger.debug("push stub: dispatch suppressed", {
    userId: params.userId,
    stream: params.stream,
  });
  return { skipped: true, reason: "vapid-not-provisioned" };
}
