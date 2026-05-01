/**
 * Phase 17 — Marketplace publisher.
 *
 * `publishCourseAsListing` builds a frozen export payload via the
 * exporter and inserts a `MarketplaceListing` row. `unpublishListing`
 * soft-unpublishes (preserves adoption audit trail).
 *
 * Both validate that the caller is the source course's professor (or
 * MASTERALP_STAFF). API routes do the auth check; this service
 * function trusts its caller.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  marketplaceConceptGraphPayloadSchema,
  marketplaceQuestionBankPayloadSchema,
} from "@/lib/types/marketplace";
import {
  exportConceptGraphPayload,
  exportQuestionBankPayload,
} from "./exporter";

export interface PublishArgs {
  courseId: string;
  publisherId: string;
  kind: "QUESTION_BANK" | "CONCEPT_GRAPH";
  /** Required when kind=QUESTION_BANK; ignored otherwise. */
  questionBankId?: string;
  title: string;
  description?: string;
  tags?: string[];
}

export interface PublishResult {
  listingId: string;
  payloadByteLen: number;
}

export async function publishCourseAsListing(
  args: PublishArgs,
): Promise<PublishResult> {
  if (args.kind === "QUESTION_BANK" && !args.questionBankId) {
    throw new Error("publishCourseAsListing: questionBankId required for QUESTION_BANK");
  }

  let payload: unknown;
  if (args.kind === "QUESTION_BANK") {
    const built = await exportQuestionBankPayload({
      questionBankId: args.questionBankId!,
    });
    // Validate before persistence — catches schema drift early.
    marketplaceQuestionBankPayloadSchema.parse(built);
    payload = built;
  } else {
    const built = await exportConceptGraphPayload({ courseId: args.courseId });
    marketplaceConceptGraphPayloadSchema.parse(built);
    payload = built;
  }

  const listing = await db.marketplaceListing.create({
    data: {
      courseId: args.courseId,
      publishedBy: args.publisherId,
      kind: args.kind,
      title: args.title,
      description: args.description,
      tags: args.tags ?? [],
      payload: payload as object,
    },
    select: { id: true },
  });

  const payloadByteLen = JSON.stringify(payload).length;

  try {
    await db.learningEvent.create({
      data: {
        type: "MARKETPLACE_LISTING_PUBLISHED",
        userId: args.publisherId,
        courseId: args.courseId,
        payload: {
          listingId: listing.id,
          kind: args.kind,
          title: args.title,
          payloadByteLen,
        },
      },
    });
  } catch (err) {
    logger.warn("MARKETPLACE_LISTING_PUBLISHED event failed", {
      listingId: listing.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return { listingId: listing.id, payloadByteLen };
}

export async function unpublishListing(args: {
  listingId: string;
  actorId: string;
}): Promise<void> {
  await db.marketplaceListing.update({
    where: { id: args.listingId },
    data: { isActive: false },
  });
}

export async function republishListing(args: {
  listingId: string;
  actorId: string;
}): Promise<void> {
  await db.marketplaceListing.update({
    where: { id: args.listingId },
    data: { isActive: true },
  });
}
