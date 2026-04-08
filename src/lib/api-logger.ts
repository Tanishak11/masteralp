import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";

/**
 * Wraps an API route handler with structured request/response logging.
 * Use for critical routes where observability matters.
 *
 * Usage:
 *   export const GET = withApiLogging(async (req) => { ... });
 */
export function withApiLogging(
  handler: (req: Request, ctx: unknown) => Promise<Response | NextResponse>,
  routeName?: string
) {
  return async (req: Request, ctx: unknown): Promise<Response | NextResponse> => {
    const start = Date.now();
    const method = req.method;
    const url = new URL(req.url);
    const path = url.pathname;

    try {
      const response = await handler(req, ctx);
      const duration = Date.now() - start;

      logger.info("API request", {
        method,
        path,
        route: routeName,
        status: response.status,
        durationMs: duration,
      });

      return response;
    } catch (err) {
      const duration = Date.now() - start;

      logger.error("API request failed", {
        method,
        path,
        route: routeName,
        durationMs: duration,
        error: err instanceof Error ? err.message : String(err),
      });

      return NextResponse.json(
        { error: "Internal server error" },
        { status: 500 }
      );
    }
  };
}
