import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required");
  }

  const adapter = new PrismaPg({ connectionString });

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

function getPrismaClient(): PrismaClient {
  // Drop a stale cached client when the schema has grown new models the
  // running process doesn't know about yet (dev hot-reload after a
  // `prisma generate`). Add new models here as they're introduced.
  if (
    globalForPrisma.prisma &&
    (!("studySession" in globalForPrisma.prisma) ||
      !("directorState" in globalForPrisma.prisma) ||
      !("sessionDirectorDecision" in globalForPrisma.prisma) ||
      !("embeddingJob" in globalForPrisma.prisma) ||
      !("strategicPlan" in globalForPrisma.prisma) ||
      !("atlasNudge" in globalForPrisma.prisma) ||
      !("reflectionScore" in globalForPrisma.prisma))
  ) {
    globalForPrisma.prisma = undefined as unknown as PrismaClient;
  }
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = createPrismaClient();
  }
  return globalForPrisma.prisma;
}

// Lazy proxy: defer connection until first property access at runtime,
// so importing this module during build-time page data collection is safe.
export const db = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrismaClient();
    return (client as unknown as Record<string | symbol, unknown>)[prop];
  },
});
