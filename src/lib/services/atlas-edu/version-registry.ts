import { db } from "@/lib/db";
import type { AtlasEduModelStatus, Prisma } from "@/generated/prisma/client";

/**
 * Phase 20 — `AtlasEduModelVersion` lifecycle wrappers.
 *
 * Lifecycle: register (TRAINING) → markReady (READY) → promote (ACTIVE,
 * automatically retires the prior ACTIVE row). `getActive()` returns the
 * single ACTIVE version or null. The unique constraint on `name` enforces
 * one row per `atlas-edu-vN.M-…` checkpoint.
 */

export type RegisterVersionArgs = {
  name: string;
  baseModel: string;
  trainingDataset: Prisma.InputJsonValue;
  modalEndpoint?: string | null;
  modelPath?: string | null;
  costPer1kTokens?: number;
};

export async function registerVersion(args: RegisterVersionArgs) {
  return db.atlasEduModelVersion.create({
    data: {
      name: args.name,
      baseModel: args.baseModel,
      trainingDataset: args.trainingDataset,
      modalEndpoint: args.modalEndpoint ?? null,
      modelPath: args.modelPath ?? null,
      costPer1kTokens: args.costPer1kTokens ?? 0,
      status: "TRAINING",
    },
  });
}

export async function markReady(
  id: string,
  evalSummary: Prisma.InputJsonValue,
) {
  return db.atlasEduModelVersion.update({
    where: { id },
    data: {
      status: "READY",
      evalSummary,
      trainedAt: new Date(),
    },
  });
}

/**
 * READY → ACTIVE; auto-retires any other ACTIVE row in the same transaction.
 */
export async function promote(id: string) {
  return db.$transaction(async (tx) => {
    await tx.atlasEduModelVersion.updateMany({
      where: { status: "ACTIVE", NOT: { id } },
      data: { status: "RETIRED" },
    });
    return tx.atlasEduModelVersion.update({
      where: { id },
      data: { status: "ACTIVE", promotedAt: new Date() },
    });
  });
}

export async function retire(id: string) {
  return db.atlasEduModelVersion.update({
    where: { id },
    data: { status: "RETIRED" },
  });
}

export async function getActive() {
  return db.atlasEduModelVersion.findFirst({
    where: { status: "ACTIVE" },
    orderBy: { promotedAt: "desc" },
  });
}

export async function getById(id: string) {
  return db.atlasEduModelVersion.findUnique({ where: { id } });
}

export async function listVersions(limit = 50) {
  return db.atlasEduModelVersion.findMany({
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(1, limit), 200),
  });
}

export const TERMINAL_STATUSES: AtlasEduModelStatus[] = ["RETIRED"];
