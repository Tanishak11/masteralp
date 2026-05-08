import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service — MasterAlp",
  description:
    "The terms under which you use MasterAlp's adaptive learning platform.",
};

const LAST_UPDATED = "May 7, 2026";

/**
 * Plain-English Terms of Service for the pilot phase. Counsel must
 * review before institutional outreach — this version is conservative
 * but template-shaped, not a substitute for legal review.
 */
export default function TermsPage() {
  return (
    <article className="max-w-3xl mx-auto px-6 py-16 prose prose-slate dark:prose-invert">
      <h1>Terms of Service</h1>
      <p className="text-sm text-muted-foreground">
        Last updated: {LAST_UPDATED}
      </p>

      <p>
        These Terms govern your use of MasterAlp. By creating an
        account or otherwise using the service you agree to them. If
        you don&apos;t agree, please don&apos;t use the service.
      </p>

      <h2>The service</h2>
      <p>
        MasterAlp provides adaptive learning, assessment, and analytics
        tools for higher-education courses. We may add, remove, or
        change features. We&apos;ll give material notice (at least 14
        days, in-product) before substantive changes that affect how
        you can use the platform.
      </p>

      <h2>Accounts</h2>
      <ul>
        <li>
          You must provide accurate information at signup and keep
          your credentials secure.
        </li>
        <li>
          You may not share your account, attempt to access another
          user&apos;s data, or scrape the platform.
        </li>
        <li>
          Professors are responsible for the content they upload and
          the assessments they publish.
        </li>
        <li>
          We may suspend an account that violates these Terms or that
          is being used in a way that endangers other users (e.g.
          credential stuffing, abusive language to other users).
        </li>
      </ul>

      <h2>Acceptable use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>
          Upload material you don&apos;t have rights to share, or that
          contains malware, hate content, or content unlawful under
          applicable law.
        </li>
        <li>
          Reverse-engineer the adaptive engine or use the service to
          build a competing product.
        </li>
        <li>
          Submit prompt-injection payloads or otherwise attempt to
          manipulate AI responses, grading, or analytics.
        </li>
        <li>
          Use the service to cheat on, or facilitate cheating on,
          assessments outside MasterAlp&apos;s designed flows.
        </li>
      </ul>

      <h2>Your content</h2>
      <p>
        You retain ownership of materials you upload and answers you
        submit. You grant MasterAlp a non-exclusive licence to process
        that content solely to operate the service for you and your
        institution. We do not use student answers, materials, or PII
        to train third-party AI models — see the{" "}
        <Link href="/privacy">Privacy Policy</Link>.
      </p>

      <h2>Pricing &amp; cancellation</h2>
      <p>
        Paid plans are billed monthly or annually as shown at checkout.
        You may cancel at any time; cancellation takes effect at the
        end of the current billing period. Pilot terms are governed by
        a separate written agreement with the institution.
      </p>

      <h2>Disclaimer of warranties</h2>
      <p>
        The service is provided &ldquo;as is&rdquo; without warranties
        of any kind. AI-generated content can be wrong; treat it as a
        study aid, not authoritative answers. Do not rely on MasterAlp
        for high-stakes decisions without independent verification.
      </p>

      <h2>Limitation of liability</h2>
      <p>
        To the fullest extent permitted by law, MasterAlp and its
        owners are not liable for indirect, incidental, special,
        consequential, or punitive damages, or loss of profits,
        revenue, or data, arising from or related to your use of the
        service. Our aggregate liability under these Terms will not
        exceed the amount you paid us in the twelve months before the
        event giving rise to the claim, or US$100 if greater.
      </p>

      <h2>Governing law &amp; disputes</h2>
      <p>
        These Terms are governed by the laws of the State of
        California. Disputes will be brought in the state or federal
        courts located in Santa Clara County, California.
      </p>

      <h2>Changes</h2>
      <p>
        We may update these Terms; material changes are announced
        in-product at least 14 days in advance. Continued use after
        changes take effect means you accept them.
      </p>

      <h2>Contact</h2>
      <p>
        Questions: <a href="mailto:legal@masteralp.com">legal@masteralp.com</a>.
      </p>
    </article>
  );
}
