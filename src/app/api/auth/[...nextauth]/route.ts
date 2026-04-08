import { NextRequest } from "next/server";
import { handlers } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { tooManyRequests } from "@/lib/api-utils";

export const { GET } = handlers;

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for") || "unknown";
  const { success } = rateLimit(`auth:${ip}`, 10, 60_000);
  if (!success) return tooManyRequests();

  return handlers.POST(req);
}
