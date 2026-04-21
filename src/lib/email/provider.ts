import { logger } from "@/lib/logger";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<{ success: boolean; messageId?: string }>;
}

class ConsoleEmailProvider implements EmailProvider {
  async send(message: EmailMessage) {
    logger.info("Email sent (console)", {
      to: message.to,
      subject: message.subject,
    });
    return { success: true, messageId: `dev-${Date.now()}` };
  }
}

class SendGridEmailProvider implements EmailProvider {
  async send(message: EmailMessage) {
    try {
      const sgMail = await import("@sendgrid/mail");
      sgMail.default.setApiKey(process.env.SENDGRID_API_KEY!);

      const [response] = await sgMail.default.send({
        to: message.to,
        from: process.env.EMAIL_FROM || "MasterAlp <noreply@masteralp.com>",
        subject: message.subject,
        html: message.html,
        text: message.text,
      });

      const messageId = response?.headers?.["x-message-id"] as string | undefined;
      logger.info("Email sent (sendgrid)", { to: message.to, subject: message.subject, messageId });
      return { success: true, messageId };
    } catch (error) {
      logger.error("SendGrid email failed, falling back to console", {
        error: error instanceof Error ? error.message : String(error),
      });
      return new ConsoleEmailProvider().send(message);
    }
  }
}

class ResendEmailProvider implements EmailProvider {
  async send(message: EmailMessage) {
    try {
      const { Resend } = await import("resend");
      const resend = new Resend(process.env.RESEND_API_KEY!);

      const { data, error } = await resend.emails.send({
        from: process.env.EMAIL_FROM || "MasterAlp <noreply@masteralp.com>",
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
      });

      if (error) {
        throw new Error(error.message);
      }

      logger.info("Email sent (resend)", { to: message.to, subject: message.subject, messageId: data?.id });
      return { success: true, messageId: data?.id };
    } catch (error) {
      logger.error("Resend email failed, falling back to console", {
        error: error instanceof Error ? error.message : String(error),
      });
      return new ConsoleEmailProvider().send(message);
    }
  }
}

let cachedProvider: EmailProvider | null = null;

export function getEmailProvider(): EmailProvider {
  if (cachedProvider) return cachedProvider;

  const provider = process.env.EMAIL_PROVIDER || "console";

  switch (provider) {
    case "sendgrid":
      cachedProvider = new SendGridEmailProvider();
      break;
    case "resend":
      cachedProvider = new ResendEmailProvider();
      break;
    default:
      cachedProvider = new ConsoleEmailProvider();
  }

  return cachedProvider;
}

export function setEmailProvider(p: EmailProvider) {
  cachedProvider = p;
}
