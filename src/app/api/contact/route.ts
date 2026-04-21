import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { apiError } from "@/lib/api-utils";
import { getEmailProvider } from "@/lib/email/provider";

const bodySchema = z.object({
  name: z.string().min(2).max(100),
  email: z.email(),
  institution: z.string().max(200).optional().nullable(),
  role: z.string().max(100).optional().nullable(),
  reason: z.string().max(100).optional().nullable(),
  message: z.string().min(10).max(5000),
});

const SALES_INBOX = process.env.SALES_INBOX || "hello@masteralp.com";

/**
 * POST /api/contact
 *
 * Public marketing contact form endpoint. Rate-limited per IP.
 * Sends a notification to the configured sales inbox via the email
 * provider abstraction. Falls back to logging if no email provider
 * is configured (so submissions aren't lost in dev).
 */
export async function POST(req: Request) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const limit = rateLimit(`contact:${ip}`, 5, 60 * 60 * 1000);
    if (!limit.success) {
      return apiError("Too many requests — please try again later", 429);
    }

    const body = await req.json();
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return apiError(
        `Validation error: ${parsed.error.issues.map((i) => i.message).join(", ")}`,
        422,
      );
    }

    const { name, email, institution, role, reason, message } = parsed.data;

    // Build a clean plain-text + HTML message for the sales inbox
    const subject = `[MasterAlp contact] ${reason || "General inquiry"} — ${name}`;
    const lines = [
      `New contact form submission:`,
      ``,
      `From:        ${name} <${email}>`,
      `Institution: ${institution || "—"}`,
      `Role:        ${role || "—"}`,
      `Reason:      ${reason || "—"}`,
      ``,
      `Message:`,
      message,
      ``,
      `---`,
      `IP: ${ip}`,
      `Time: ${new Date().toISOString()}`,
    ];
    const text = lines.join("\n");
    const html = `
      <h2>New contact form submission</h2>
      <table style="border-collapse: collapse; font-family: -apple-system, sans-serif;">
        <tr><td style="padding: 4px 12px 4px 0; color: #71717a; font-size: 12px;">From</td><td style="padding: 4px 0;"><strong>${escapeHtml(name)}</strong> &lt;${escapeHtml(email)}&gt;</td></tr>
        <tr><td style="padding: 4px 12px 4px 0; color: #71717a; font-size: 12px;">Institution</td><td style="padding: 4px 0;">${escapeHtml(institution || "—")}</td></tr>
        <tr><td style="padding: 4px 12px 4px 0; color: #71717a; font-size: 12px;">Role</td><td style="padding: 4px 0;">${escapeHtml(role || "—")}</td></tr>
        <tr><td style="padding: 4px 12px 4px 0; color: #71717a; font-size: 12px;">Reason</td><td style="padding: 4px 0;">${escapeHtml(reason || "—")}</td></tr>
      </table>
      <h3 style="margin-top: 24px; font-size: 14px;">Message</h3>
      <p style="white-space: pre-wrap; font-size: 14px; line-height: 1.6;">${escapeHtml(message)}</p>
      <hr style="margin-top: 24px; border: 0; border-top: 1px solid #e4e4e7;">
      <p style="font-size: 11px; color: #a1a1aa;">IP: ${escapeHtml(ip)} · ${new Date().toISOString()}</p>
    `;

    try {
      const provider = getEmailProvider();
      await provider.send({
        to: SALES_INBOX,
        subject,
        html,
        text,
      });
    } catch (emailErr) {
      // Don't fail the request if the email send fails — log the message
      // contents so it isn't lost.
      logger.error("Contact form email send failed", {
        error: emailErr instanceof Error ? emailErr.message : String(emailErr),
        from: email,
        subject,
      });
    }

    logger.info("Contact form submission", { from: email, reason, institution });

    return NextResponse.json({ ok: true });
  } catch (err) {
    logger.error("Contact form error", {
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError("Failed to send message", 500);
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
