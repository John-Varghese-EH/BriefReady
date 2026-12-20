import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/LegalPageShell";

export const metadata: Metadata = {
  title: "AI & Commercial Quote Disclaimer",
  description:
    "Important disclosures regarding BriefReady's quote-grounded AI verification, Readiness Scores, risk buffers, and non-legal nature.",
  alternates: { canonical: "/disclaimer" },
};

export default function DisclaimerPage() {
  return (
    <LegalPageShell
      currentPath="/disclaimer"
      title="AI & Commercial Quote Disclaimer"
      subtitle="BriefReady is an evidence-first drafting and scope-auditing aid. It does not replace human review, legal counsel, or formal Statements of Work."
    >
      <section>
        <h2>1. Evidence-First Verification Limits</h2>
        <p>
          BriefReady&apos;s Stage 3 verifier checks every AI-extracted claim
          against a verbatim substring in the source text and downgrades
          ungrounded claims to <code>To be confirmed</code>. However, automated
          language models and deterministic pattern scanners can still
          misinterpret context, sarcasm, implied dependencies, or industry-specific
          jargon. Always review both the X-Ray Source Lens and the Compiled
          Brief before sending a proposal.
        </p>
      </section>

      <section>
        <h2>2. Readiness Scores &amp; Commercial Risk Buffers</h2>
        <p>
          The <strong>Readiness Score</strong> (0 to 100%), commercial verdict (
          <em>Safe to Quote</em>, <em>Conditional Estimate Only</em>,{" "}
          <em>Do Not Quote Yet</em>), and recommended contingency buffer
          percentages are heuristic indicators derived from the 6 scope pillars
          and detected contradiction patterns. They are{" "}
          <strong>not</strong> financial, pricing, or actuarial guarantees.
        </p>
      </section>

      <section>
        <h2>3. Not Legal or Contractual Advice</h2>
        <p>
          BriefReady does not provide legal, tax, or regulatory advice. Outputs
          exported from BriefReady (including Markdown briefs, emails, WhatsApp
          messages, and Jira tasks) are working drafts and do not constitute
          binding contracts or Statements of Work (SOW). Consult a qualified
          legal professional for binding contract terms, IP assignment, and
          liability clauses.
        </p>
      </section>

      <section>
        <h2>4. Related Policies</h2>
        <p>
          For details on how client messages and API keys are handled, see our{" "}
          <Link href="/privacy" className="underline hover:text-ink">
            Privacy Policy
          </Link>{" "}
          and{" "}
          <Link href="/terms" className="underline hover:text-ink">
            Terms of Service
          </Link>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
