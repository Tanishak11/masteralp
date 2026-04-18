import { logger } from "@/lib/logger";

// ───────────────────────────────────────────────────────────────────────────
//  error-tracking.ts
//
//  Abstract error tracking layer that conditionally forwards to Sentry when
//  `SENTRY_DSN` is configured. Without the env var, it's a no-op beyond the
//  structured logger — you get the same API either way.
//
//  Sentry is loaded dynamically the first time an error is reported so that
//  a project without `@sentry/nextjs` installed (or without SENTRY_DSN set)
//  pays zero cost at build time.
// ───────────────────────────────────────────────────────────────────────────

interface ErrorContext {
  userId?: string;
  route?: string;
  action?: string;
  [key: string]: unknown;
}

type SentryLike = {
  init?: (opts: Record<string, unknown>) => void;
  captureException?: (err: unknown, opts?: Record<string, unknown>) => void;
  captureMessage?: (msg: string, opts?: Record<string, unknown>) => void;
  setUser?: (user: { id?: string; email?: string; username?: string } | null) => void;
};

let sentryPromise: Promise<SentryLike | null> | null = null;

/**
 * Lazily load + init the Sentry SDK. Returns null (no-op) when SENTRY_DSN
 * is not set, so the rest of the codebase can call captureException without
 * caring whether Sentry is configured.
 */
async function getSentry(): Promise<SentryLike | null> {
  if (!process.env.SENTRY_DSN) return null;
  if (sentryPromise) return sentryPromise;

  sentryPromise = (async () => {
    try {
      const mod = (await import("@sentry/nextjs")) as unknown as SentryLike;
      if (typeof mod.init === "function") {
        mod.init({
          dsn: process.env.SENTRY_DSN,
          environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development",
          // Match the git commit for source-mapping stack traces.
          // GIT_COMMIT_SHA is set by Cloud Build; VERCEL_GIT_COMMIT_SHA is the
          // Vercel equivalent. Whichever is present wins.
          release: process.env.GIT_COMMIT_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA ?? undefined,
          // Sensible defaults — tweak in Sentry project settings, not here.
          tracesSampleRate: 0.1,
          // Don't send PII (user email) by default — we set it via `setUser`
          // only when captureException is called with a userId.
          sendDefaultPii: false,
        });
      }
      return mod;
    } catch (err) {
      logger.warn("Sentry dynamic import failed; falling back to logger only", {
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  })();

  return sentryPromise;
}

export function captureException(error: unknown, context?: ErrorContext) {
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;

  logger.error(message, {
    ...context,
    stack,
    severity: "exception",
  });

  // Fire-and-forget Sentry forward. Never block or throw from this.
  void getSentry().then((sentry) => {
    try {
      sentry?.captureException?.(error, {
        extra: context,
        tags: {
          route: context?.route,
          action: context?.action,
        },
      });
    } catch {
      // swallow — we already logged above
    }
  });
}

export function captureMessage(message: string, context?: ErrorContext) {
  logger.warn(message, {
    ...context,
    severity: "message",
  });

  void getSentry().then((sentry) => {
    try {
      sentry?.captureMessage?.(message, { extra: context });
    } catch {
      // swallow
    }
  });
}

export function setUser(user: { id: string; email?: string; role?: string }) {
  logger.info("User context set", {
    userId: user.id,
    email: user.email,
    role: user.role,
  });

  void getSentry().then((sentry) => {
    try {
      sentry?.setUser?.({
        id: user.id,
        username: user.role,
        // Don't forward email unless explicitly needed — respect sendDefaultPii.
      });
    } catch {
      // swallow
    }
  });
}
