import { db } from "@/lib/db";
import { Award, Shield } from "lucide-react";

/**
 * UX Wave 8 — Single-credential embeddable widget.
 *
 * Renders one verifiable credential card sized for embedding in a
 * personal site or LinkedIn post. Public — no auth — but only renders
 * when the credential's owner has a public handle (visibility honored).
 *
 * Usage: `<iframe src="https://atlas.edu/embed/credential?id=<id>" />`
 * or via the `<atlas-credential id="…">` web-component shim from
 * /embed.js.
 */

export const dynamic = "force-dynamic";

export default async function CredentialEmbedPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const { id } = await searchParams;
  if (!id) return <NotFound />;

  const credential = await db.masteryCredential
    .findUnique({
      where: { id },
      select: {
        id: true,
        level: true,
        issuedAt: true,
        revokedAt: true,
        universalConcept: { select: { name: true } },
        student: { select: { name: true, handle: true } },
      },
    })
    .catch(() => null);

  if (!credential || !credential.student.handle) {
    return <NotFound />;
  }

  const status = credential.revokedAt ? "revoked" : "valid";

  return (
    <div className="p-3 max-w-md">
      <article className="rounded-pebble border border-border bg-surface-elevated p-5 shadow-depth-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-pill bg-summit-soft text-momentum-deep px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest">
            <Award className="h-3 w-3" /> Atlas credential
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest ${
              status === "valid"
                ? "bg-progress-soft text-progress-deep"
                : "bg-destructive/10 text-destructive"
            }`}
          >
            <Shield className="h-3 w-3" /> {status}
          </span>
        </div>
        <h2 className="mt-3 text-lg font-bold text-ink-strong leading-tight">
          {credential.universalConcept.name}
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          {credential.student.name} · Level {credential.level}
        </p>
        <p className="mt-2 text-[11px] text-ink-subtle">
          Issued {new Date(credential.issuedAt).toLocaleDateString()}
        </p>
        <a
          href={`/verify/${credential.id}`}
          target="_top"
          className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-momentum-deep hover:underline"
        >
          Verify this credential →
        </a>
      </article>
    </div>
  );
}

function NotFound() {
  return (
    <div className="p-3 max-w-md">
      <article className="rounded-pebble border border-dashed border-border bg-surface-canvas p-5 text-center">
        <p className="text-sm text-ink-muted">Credential unavailable.</p>
      </article>
    </div>
  );
}
