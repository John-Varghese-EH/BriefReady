import type { Metadata } from "next";
import Link from "next/link";
import { ClearLocalDataButton } from "@/components/ClearLocalDataButton";
import { LegalPageShell } from "@/components/LegalPageShell";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How BriefReady protects client confidentiality with zero server-side retention, local PII masking, and browser-only draft storage.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalPageShell
      currentPath="/privacy"
      title="Privacy Policy"
      subtitle="BriefReady is engineered for zero-login speed and zero server-side message retention. Your client messages, archives, and API keys stay under your control."
    >
      <section>
        <h2>1. Zero Server-Side Retention &amp; No Accounts</h2>
        <p>
          BriefReady does not require user accounts, logins, or profiles, and
          does not operate a persistent application database for user content.
          Client messages, uploaded chat archives (<code>.zip</code>,{" "}
          <code>.txt</code>, <code>.eml</code>, <code>.json</code>), compiled
          briefs, and Bring-Your-Own-Key (BYOK) API keys are{" "}
          <strong>never stored, logged, or retained</strong> on BriefReady
          servers after an API request completes.
        </p>
      </section>

      <section>
        <h2>2. Client-Side PII Protection</h2>
        <p>
          By default, BriefReady runs a local scrubber in your browser before
          sending text to <code>/api/analyze</code>. Detected email addresses,
          phone numbers, and URLs are replaced with reversible placeholders (
          <code>[EMAIL_1]</code>, <code>[PHONE_1]</code>, <code>[URL_1]</code>)
          and restored locally in your browser once the audit returns. You can
          toggle PII masking per session in the workspace or set the default in
          Settings.
        </p>
      </section>

      <section>
        <h2>3. Local Browser Storage</h2>
        <p>
          To make the workspace usable across reloads without an account,
          BriefReady stores optional preferences and your most recent drafts{" "}
          <strong>only in your own browser&apos;s</strong>{" "}
          <code>localStorage</code>:
        </p>
        <ul className="mt-2">
          <li>
            <code>briefready:prefs:v1</code> — Workspace preferences, scope
            profile, custom red-flag terms, and webhook URLs you save.
          </li>
          <li>
            <code>briefready:drafts:v1</code> — Up to 8 recent audited briefs
            when Auto-Save Drafts is enabled.
          </li>
          <li>
            <code>briefready:byok:v1</code> — Stored only if you explicitly
            check &ldquo;Remember key in browser localStorage&rdquo;.
          </li>
          <li>
            <code>briefready:theme:v1</code> — Your Light / Dark / System theme
            selection.
          </li>
        </ul>
        <div className="mt-4">
          <ClearLocalDataButton />
        </div>
      </section>

      <section>
        <h2>4. Third-Party AI Providers &amp; Outbound Webhooks</h2>
        <p>
          When you run an AI-assisted audit (rather than the local Deterministic
          Engine), the masked text you submit is transmitted over HTTPS to the
          selected inference provider:
        </p>
        <ul className="mt-2">
          <li>
            <strong>Free Demo Tier:</strong> Processed via Google Gemini API
            using the server&apos;s configured key, subject to Google&apos;s API
            data processing terms.
          </li>
          <li>
            <strong>BYOK Mode:</strong> Sent using your ephemeral{" "}
            <code>x-byok-key</code> header directly to Google Gemini, Groq, or
            OpenRouter under your own provider account terms.
          </li>
          <li>
            <strong>Outbound Webhooks:</strong> When you explicitly click
            Dispatch in Integrations &amp; Handoff, BriefReady forwards the
            summary payload to the Slack, Discord, or custom HTTPS webhook URL
            you provided.
          </li>
        </ul>
      </section>

      <section>
        <h2>5. Rate Limiting &amp; Infrastructure Logs</h2>
        <p>
          To protect the free demo tier from abuse, <code>/api/analyze</code>{" "}
          may evaluate a transient sliding-window counter keyed by IP address
          using Upstash Redis when configured. Standard hosting edge logs
          (such as HTTP status codes and request timestamps) may be processed
          temporarily by the infrastructure host for reliability and security.
        </p>
      </section>

      <section>
        <h2>6. Your Rights (GDPR, CCPA, &amp; DPDP Act)</h2>
        <p>
          Because BriefReady does not store personal data or message history on
          our servers, you can exercise full erasure and control at any time by
          clearing your browser storage using the button above or in{" "}
          <strong>Settings &rarr; Privacy &amp; Data</strong>. For questions or
          open-source deployment inquiries, please visit the{" "}
          <a
            href="https://github.com/John-Varghese-EH/BriefReady"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-ink"
          >
            BriefReady GitHub repository
          </a>{" "}
          or review our{" "}
          <Link href="/cookies" className="underline hover:text-ink">
            Cookie &amp; Storage Policy
          </Link>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
