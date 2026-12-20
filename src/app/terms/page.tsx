import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/LegalPageShell";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "Terms of Service governing use of the BriefReady web application, BYOK integrations, webhooks, and Apache 2.0 open-source license.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <LegalPageShell
      currentPath="/terms"
      title="Terms of Service"
      subtitle="By accessing or using BriefReady, you agree to these Terms of Service and our accompanying Privacy Policy and AI & Quote Disclaimer."
    >
      <section>
        <h2>1. Description of Service</h2>
        <p>
          BriefReady is an evidence-first project brief compiler designed to
          help freelancers, agencies, and product teams audit unstructured
          client messages, identify ambiguous scope, and draft clarification
          questions. BriefReady may be used with the built-in Deterministic
          Engine, the optional Free Demo AI tier, or your own Bring-Your-Own-Key
          (BYOK) AI provider credentials.
        </p>
      </section>

      <section>
        <h2>2. Acceptable Use</h2>
        <p>You agree not to misuse BriefReady. In particular, you must not:</p>
        <ul className="mt-2">
          <li>
            Attempt to bypass, flood, or automate scraping against the Free Demo
            rate limits or API endpoints.
          </li>
          <li>
            Use the webhook dispatcher (<code>/api/webhook</code>) to probe
            internal networks, private IP ranges, or unauthorized third-party
            endpoints.
          </li>
          <li>
            Submit unlawful, infringing, or malicious payloads, or violate any
            applicable data protection laws when processing client
            communications.
          </li>
        </ul>
      </section>

      <section>
        <h2>3. BYOK Credentials &amp; Third-Party Services</h2>
        <p>
          If you supply a Gemini, Groq, or OpenRouter API key, or configure
          Slack, Discord, or custom webhook URLs, you are solely responsible for
          complying with those third-party providers&apos; terms, rate limits,
          and billing policies. BriefReady is not liable for charges, quota
          exhaustion, or downtime on third-party APIs.
        </p>
      </section>

      <section>
        <h2>4. Open-Source License &amp; Intellectual Property</h2>
        <p>
          The BriefReady source code is licensed under the{" "}
          <strong>Apache License, Version 2.0</strong> (see the{" "}
          <code>LICENSE</code> file in the repository). You retain all rights
          and ownership over the client messages you paste and the briefs you
          compile or export.
        </p>
      </section>

      <section>
        <h2>5. Disclaimer of Warranties</h2>
        <p>
          BriefReady is provided on an{" "}
          <strong>&ldquo;AS IS&rdquo; and &ldquo;AS AVAILABLE&rdquo;</strong>{" "}
          basis without warranties of any kind, express or implied, including
          merchantability, fitness for a particular purpose, accuracy, or
          non-infringement. Please also read our{" "}
          <Link href="/disclaimer" className="underline hover:text-ink">
            AI &amp; Commercial Quote Disclaimer
          </Link>
          .
        </p>
      </section>

      <section>
        <h2>6. Limitation of Liability</h2>
        <p>
          To the maximum extent permitted by applicable law, BriefReady and its
          contributors shall not be liable for any indirect, incidental,
          special, consequential, or punitive damages, or any loss of profits,
          revenue, data, or commercial disputes arising from your use of
          generated briefs, readiness scores, or risk buffers.
        </p>
      </section>

      <section>
        <h2>7. Changes to These Terms</h2>
        <p>
          We may update these Terms from time to time to reflect product or
          legal changes. Continued use of BriefReady after updates constitutes
          acceptance of the revised Terms.
        </p>
      </section>
    </LegalPageShell>
  );
}
