import { NextResponse } from "next/server";
import crypto from "crypto";
import { hash } from "bcryptjs";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { z } from "zod/v4";
import { rateLimit } from "@/lib/rate-limit";
import { tooManyRequests } from "@/lib/api-utils";
import { BCRYPT_COST, passwordSchema } from "@/lib/auth-password";
import { recordAuditEvent, auditCtxFromRequest } from "@/lib/audit-log";
import { getEmailProvider } from "@/lib/email/provider";
import { verifyEmailEmail, newProfessorPendingAdminEmail } from "@/lib/email/templates";
import { isDemoEmail } from "@/lib/stripe";
import { isValidPromoCode } from "@/lib/promo";

const registerSchema = z.object({
  name: z.string().min(2),
  email: z.email(),
  password: passwordSchema,
  role: z.enum(["PROFESSOR", "STUDENT"]),
  // Optional pilot promo code. When it matches PILOT_PROMO_CODE the user
  // is created with paymentStatus=EXEMPT (same effect as @demo.edu auto-
  // exempt path). Lets us onboard the SJSU pilot without anyone touching
  // a credit card. Code lives in env so it's rotatable without a deploy.
  promoCode: z.string().trim().min(1).max(40).optional(),
});

const BASE_URL = process.env.NEXTAUTH_URL || "http://localhost:3000";
const VERIFY_TOKEN_EXPIRY_MS = 24 * 60 * 60 * 1000; // 24 hours

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for") || "unknown";
    const { success } = rateLimit(`register:${ip}`, 5, 60_000);
    if (!success) return tooManyRequests();

    const body = await req.json();
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid input", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { name, email, password, role, promoCode } = parsed.data;
    const promoApplied = isValidPromoCode(promoCode);

    const exists = await db.user.findUnique({ where: { email } });
    if (exists) {
      return NextResponse.json(
        { error: "Email already registered" },
        { status: 409 }
      );
    }

    let university = await db.university.findFirst();
    if (!university) {
      university = await db.university.create({
        data: {
          name: "Demo University",
          slug: "demo-university",
          domain: "demo.edu",
        },
      });
    }

    // Open registration: no email-domain restriction. Any valid email can
    // sign up. To re-enable a domain allowlist, gate on `university.domain`
    // here (or read from an env var like ALLOWED_EMAIL_DOMAINS).

    const passwordHash = await hash(password, BCRYPT_COST);

    const verificationToken = crypto.randomBytes(32).toString("hex");
    const verificationExpires = new Date(
      Date.now() + VERIFY_TOKEN_EXPIRY_MS
    ).toISOString();

    const basePrefs: Record<string, unknown> = {
      emailVerificationToken: verificationToken,
      emailVerificationExpires: verificationExpires,
    };

    // Demo-domain emails (@demo.edu) and valid pilot-promo-code users
    // bypass the paywall entirely — neither path goes through Stripe.
    // The promo code is intended for short-lived trials (e.g. CS 47 exam
    // pilot 2026-04-23); rotate or unset PILOT_PROMO_CODE on Cloud Run to
    // disable.
    const paymentStatus =
      isDemoEmail(email) || promoApplied ? "EXEMPT" : "UNPAID";

    // Professors require admin approval before they can access the platform.
    // Students are auto-approved (no gate applies to them today). Demo-domain
    // professors (@demo.edu) and promo-code professors auto-approve too —
    // the promo code implies trusted-pilot status, otherwise it'd defeat
    // the pilot setup if the professor was held in the approval queue.
    const approvalStatus =
      role === "PROFESSOR" && !isDemoEmail(email) && !promoApplied
        ? "PENDING"
        : "APPROVED";

    const user = await db.user.create({
      data: {
        name,
        email,
        passwordHash,
        role: role as "PROFESSOR" | "STUDENT",
        universityId: university.id,
        preferences: JSON.parse(JSON.stringify(basePrefs)),
        paymentStatus,
        approvalStatus,
      },
    });

    if (promoApplied) {
      logger.info("Pilot promo code applied at signup", {
        userId: user.id,
        email: user.email,
        role: user.role,
      });
    }

    try {
      const verifyUrl = `${BASE_URL}/verify-email?token=${verificationToken}`;
      const provider = getEmailProvider();
      await provider.send({
        to: user.email,
        ...verifyEmailEmail(user.name, verifyUrl),
      });
      logger.info("Verification email sent", { userId: user.id });
    } catch (emailErr) {
      // Don't block registration if the email send fails — user can request a resend.
      logger.error("Failed to send verification email at registration", {
        userId: user.id,
        error: emailErr instanceof Error ? emailErr.message : String(emailErr),
      });
    }

    // If this is a professor awaiting approval, notify every admin at the
    // university so they can triage. Non-blocking — a failure here must not
    // fail the registration.
    if (approvalStatus === "PENDING") {
      try {
        const admins = await db.user.findMany({
          where: {
            role: "UNIVERSITY_ADMIN",
            universityId: user.universityId,
          },
          select: { name: true, email: true },
        });
        if (admins.length > 0) {
          const provider = getEmailProvider();
          await Promise.all(
            admins.map((admin) =>
              provider.send({
                to: admin.email,
                ...newProfessorPendingAdminEmail({
                  adminName: admin.name,
                  professorName: user.name,
                  professorEmail: user.email,
                }),
              }),
            ),
          );
          logger.info("Admin-notify emails sent for pending professor", {
            userId: user.id,
            adminCount: admins.length,
          });
        }
      } catch (notifyErr) {
        logger.error("Failed to send admin-notify email for pending professor", {
          userId: user.id,
          error: notifyErr instanceof Error ? notifyErr.message : String(notifyErr),
        });
      }
    }

    // 2026-05 audit P1-2: append to AuditLog so registration events
    // survive runtime log retention and surface in /admin/audit.
    const auditCtx = auditCtxFromRequest(req);
    await recordAuditEvent({
      actorId: user.id,
      actorRole: user.role as
        | "STUDENT"
        | "PROFESSOR"
        | "TEACHING_ASSISTANT"
        | "UNIVERSITY_ADMIN"
        | "MASTERALP_STAFF",
      entity: "USER",
      entityId: user.id,
      action: "USER_REGISTERED",
      metadata: {
        role: user.role,
        approvalStatus,
        promoApplied,
        universityId: user.universityId,
      },
      ip: auditCtx.ip,
      userAgent: auditCtx.userAgent,
    });

    return NextResponse.json(
      { user: { id: user.id, name: user.name, email: user.email, role: user.role } },
      { status: 201 }
    );
  } catch (error) {
    logger.error("Registration error", { error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
