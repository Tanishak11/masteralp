import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";

/**
 * GET /api/credentials/[credentialId]/export?kind=linkedin|pdf|w3c-vc
 *
 * UX Wave 5 export endpoint.
 *
 * - linkedin: returns `{ url }` to LinkedIn's "add certification" deep
 *   link with prefilled fields (issuer, name, issued date, credential
 *   URL).
 * - w3c-vc: returns a JSON-LD W3C Verifiable Credential v2 doc. Reuses
 *   the credential's existing ed25519 signature (signing pass already
 *   ran at issue time) — we wrap the signed evidence in a VC envelope.
 * - pdf: returns a printable HTML doc. Browsers download it as .pdf via
 *   the response Content-Disposition. (Server-side PDF rendering with
 *   headless Chrome lands in W8 alongside the marketing rebuild.)
 *
 * Public — anyone with a credential id can verify it. The credential
 * itself contains no PII beyond the student's display name.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ credentialId: string }> },
) {
  const { credentialId } = await params;
  const url = new URL(req.url);
  const kind = z
    .enum(["linkedin", "pdf", "w3c-vc"])
    .safeParse(url.searchParams.get("kind"));
  if (!kind.success) {
    return NextResponse.json({ error: "kind=linkedin|pdf|w3c-vc required" }, { status: 422 });
  }

  const credential = await db.masteryCredential.findUnique({
    where: { id: credentialId },
    select: {
      id: true,
      level: true,
      issuedAt: true,
      revokedAt: true,
      evidence: true,
      algorithmicSignature: true,
      signingKeyId: true,
      universalConcept: { select: { name: true, slug: true } },
      student: {
        select: { name: true, handle: true, university: { select: { name: true } } },
      },
    },
  });
  if (!credential || credential.revokedAt) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? new URL(req.url).origin;
  const verifyUrl = `${baseUrl}/verify/${credential.id}`;

  if (kind.data === "linkedin") {
    const params = new URLSearchParams({
      startTask: "CERTIFICATION_NAME",
      name: `Atlas — ${credential.universalConcept.name} (Level ${credential.level})`,
      organizationName: "Atlas Education",
      issueYear: String(credential.issuedAt.getUTCFullYear()),
      issueMonth: String(credential.issuedAt.getUTCMonth() + 1),
      certUrl: verifyUrl,
      certId: credential.id,
    });
    return NextResponse.json({
      url: `https://www.linkedin.com/profile/add?${params.toString()}`,
    });
  }

  if (kind.data === "w3c-vc") {
    const vc = {
      "@context": [
        "https://www.w3.org/ns/credentials/v2",
        "https://atlas.edu/credentials/atlas-mastery-v1.jsonld",
      ],
      type: ["VerifiableCredential", "AtlasMasteryCredential"],
      issuer: {
        id: `${baseUrl}/.well-known/atlas-credentials.json`,
        name: "Atlas Education",
      },
      validFrom: credential.issuedAt.toISOString(),
      credentialSubject: {
        id: credential.student.handle
          ? `${baseUrl}/u/${credential.student.handle}`
          : null,
        name: credential.student.name,
        institution: credential.student.university?.name ?? null,
        masteryLevel: credential.level,
        universalConcept: {
          name: credential.universalConcept.name,
          slug: credential.universalConcept.slug,
        },
        evidence: credential.evidence,
      },
      proof: {
        type: "DataIntegrityProof",
        cryptosuite: "eddsa-rdfc-2022",
        created: credential.issuedAt.toISOString(),
        verificationMethod: `${baseUrl}/.well-known/atlas-credentials.json#${credential.signingKeyId}`,
        proofPurpose: "assertionMethod",
        proofValue: credential.algorithmicSignature,
      },
    };
    return new NextResponse(JSON.stringify(vc, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/ld+json; charset=utf-8",
        "Content-Disposition": `attachment; filename="atlas-credential-${credential.id}.json"`,
      },
    });
  }

  // PDF — return printable HTML. Browsers will Save-As-PDF; full
  // headless-Chrome render lands in W8.
  const html = renderCertificateHtml({
    studentName: credential.student.name ?? "Atlas Student",
    institution: credential.student.university?.name ?? null,
    conceptName: credential.universalConcept.name,
    level: credential.level,
    issuedAt: credential.issuedAt.toISOString(),
    verifyUrl,
    credentialId: credential.id,
  });
  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `inline; filename="atlas-credential-${credential.id}.html"`,
    },
  });
}

function renderCertificateHtml(args: {
  studentName: string;
  institution: string | null;
  conceptName: string;
  level: number;
  issuedAt: string;
  verifyUrl: string;
  credentialId: string;
}): string {
  const stars = "★".repeat(args.level) + "☆".repeat(5 - args.level);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Atlas credential — ${escapeHtml(args.conceptName)}</title>
<style>
  @page { size: letter landscape; margin: 0.6in; }
  body { font-family: ui-serif, Georgia, serif; color: #2A1F0F; padding: 1.2in; max-width: 9in; }
  .seal { color: #FF9600; font-size: 64px; line-height: 1; }
  .stars { font-size: 32px; letter-spacing: 6px; color: #FF9600; }
  h1 { font-size: 36px; margin: 0.2em 0; }
  h2 { font-size: 22px; margin-top: 1em; }
  .small { color: #6E6555; font-size: 12px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 18px; }
  .card { border: 1px solid #DDD; border-radius: 12px; padding: 12px; }
</style>
</head>
<body>
  <div class="seal">⭑</div>
  <p class="small">ATLAS · VERIFIED MASTERY CREDENTIAL</p>
  <h1>${escapeHtml(args.conceptName)}</h1>
  <p class="stars">${stars}</p>
  <h2>${escapeHtml(args.studentName)}</h2>
  ${args.institution ? `<p>${escapeHtml(args.institution)}</p>` : ""}
  <p class="small">Issued ${new Date(args.issuedAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}</p>
  <p class="small">Verify: <a href="${escapeHtml(args.verifyUrl)}">${escapeHtml(args.verifyUrl)}</a></p>
  <p class="small">Credential id: ${escapeHtml(args.credentialId)}</p>
</body>
</html>`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
