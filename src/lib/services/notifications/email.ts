import { getEmailProvider } from "@/lib/email/provider";
import { getPreferences, isNotificationAllowed } from "@/lib/services/preferences";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

/**
 * UX Wave 6 — Notification email channel.
 *
 * Wraps the existing `getEmailProvider()` (Resend / SendGrid / console)
 * with preference gating: a nudge only ships if the user has the
 * matching stream + channel + quiet hours allow it. The dispatch
 * surface (cron jobs, nudge generators) calls this single function;
 * the gate logic lives in lib/services/preferences.ts.
 */

export type NotificationStream = "nudges" | "system" | "social";

export interface NudgeEmailParams {
  userId: string;
  stream: NotificationStream;
  subject: string;
  html: string;
  text?: string;
  /** Optional override email — defaults to the authed user's address. */
  to?: string;
}

export type NotificationDispatchResult =
  | { sent: true; messageId?: string }
  | { skipped: true; reason: string };

export async function sendNudgeEmail(
  params: NudgeEmailParams,
): Promise<NotificationDispatchResult> {
  const prefs = await getPreferences(params.userId);
  const gate = isNotificationAllowed(prefs, params.stream, "email");
  if (!gate.allowed) {
    return { skipped: true, reason: gate.reason };
  }
  let to = params.to;
  if (!to) {
    const user = await db.user.findUnique({
      where: { id: params.userId },
      select: { email: true },
    });
    to = user?.email ?? undefined;
  }
  if (!to) {
    return { skipped: true, reason: "no-email-address" };
  }
  try {
    const result = await getEmailProvider().send({
      to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
    return { sent: true, messageId: result.messageId };
  } catch (err) {
    logger.error("nudge email send failed", {
      userId: params.userId,
      err: err instanceof Error ? err.message : String(err),
    });
    return { skipped: true, reason: "send-error" };
  }
}
