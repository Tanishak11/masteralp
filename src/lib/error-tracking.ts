import { logger } from "@/lib/logger";

interface ErrorContext {
  userId?: string;
  route?: string;
  action?: string;
  [key: string]: unknown;
}

/**
 * Abstract error tracking layer.
 * In production, swap the implementation to forward to Sentry, Datadog, etc.
 * For now, logs structured errors via the logger.
 */
export function captureException(error: unknown, context?: ErrorContext) {
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;

  logger.error(message, {
    ...context,
    stack,
    severity: "exception",
  });

  // Sentry integration point:
  // if (typeof Sentry !== "undefined") {
  //   Sentry.captureException(error, { extra: context });
  // }
}

export function captureMessage(message: string, context?: ErrorContext) {
  logger.warn(message, {
    ...context,
    severity: "message",
  });
}

export function setUser(user: { id: string; email?: string; role?: string }) {
  logger.info("User context set", {
    userId: user.id,
    email: user.email,
    role: user.role,
  });

  // Sentry integration point:
  // Sentry.setUser(user);
}
