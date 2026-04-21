import { logger } from "@/lib/logger";

export type WebhookEvent =
  | "assessment.submitted"
  | "assessment.graded"
  | "intervention.created"
  | "student.enrolled"
  | "study_plan.generated"
  | "streak.broken"
  | "retake.requested"
  | "retake.approved";

interface WebhookPayload {
  event: WebhookEvent;
  timestamp: string;
  data: Record<string, unknown>;
}

interface WebhookSubscription {
  url: string;
  secret: string;
  events: WebhookEvent[];
}

const subscriptions: WebhookSubscription[] = [];

export function registerWebhook(sub: WebhookSubscription) {
  subscriptions.push(sub);
  logger.info("Webhook registered", { url: sub.url, events: sub.events });
}

export function clearWebhooks() {
  subscriptions.length = 0;
}

async function computeSignature(
  payload: string,
  secret: string
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(payload)
  );
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function emitWebhook(
  event: WebhookEvent,
  data: Record<string, unknown>
) {
  const payload: WebhookPayload = {
    event,
    timestamp: new Date().toISOString(),
    data,
  };

  const body = JSON.stringify(payload);
  const matching = subscriptions.filter(
    (s) => s.events.includes(event) || s.events.length === 0
  );

  const results = await Promise.allSettled(
    matching.map(async (sub) => {
      const signature = await computeSignature(body, sub.secret);

      const res = await fetch(sub.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-MasterAlp-Signature": `sha256=${signature}`,
          "X-MasterAlp-Event": event,
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });

      if (!res.ok) {
        throw new Error(`Webhook ${sub.url} responded with ${res.status}`);
      }
    })
  );

  const failures = results.filter((r) => r.status === "rejected");
  if (failures.length > 0) {
    logger.warn("Webhook delivery failures", {
      event,
      failed: failures.length,
      total: matching.length,
    });
  }
}
