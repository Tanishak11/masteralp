import { NextResponse } from "next/server";
import crypto from "crypto";
import { hash } from "bcryptjs";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { z } from "zod/v4";
import { rateLimit } from "@/lib/rate-limit";
import { tooManyRequests } from "@/lib/api-utils";
import { getEmailProvider } from "@/lib/email/provider";
import { verifyEmailEmail, newProfessorPendingAdminEmail } from "@/lib/email/templates";
import { isDemoEmail } from "@/lib/stripe";

const registerSchema = z.object({
  name: z.string().min(2),
  email: z.email(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  role: z.enum(["PROFESSOR", "STUDENT"]),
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

    const { name, email, password, role } = parsed.data;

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

    const passwordHash = await hash(password, 12);

    const verificationToken = crypto.randomBytes(32).toString("hex");
    const verificationExpires = new Date(
      Date.now() + VERIFY_TOKEN_EXPIRY_MS
    ).toISOString();

    const basePrefs: Record<string, unknown> = {
      emailVerificationToken: verificationToken,
      emailVerificationExpires: verificationExpires,
    };

    // Demo-domain emails (e.g. @demo.edu) bypass the paywall entirely —
    // seeded accounts for the pilot don't go through Stripe.
    const paymentStatus = isDemoEmail(email) ? "EXEMPT" : "UNPAID";

    // Professors require admin approval before they can access the platform.
    // Students are auto-approved (no gate applies to them today). Demo-domain
    // professors (@demo.edu) auto-approve too, so seeded pilot accounts and
    // any instructor MasterAlp has already onboarded skip the queue.
    const approvalStatus =
      role === "PROFESSOR" && !isDemoEmail(email) ? "PENDING" : "APPROVED";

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
