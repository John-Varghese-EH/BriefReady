import type { Metadata } from "next";
import { ClearLocalDataButton } from "@/components/ClearLocalDataButton";
import { LegalPageShell } from "@/components/LegalPageShell";

export const metadata: Metadata = {
  title: "Cookie & Local Storage Policy",
  description:
    "BriefReady uses zero advertising or tracking cookies. Learn exactly what is stored locally in your browser for preferences, drafts, and offline PWA support.",
  alternates: { canonical: "/cookies" },
};

export default function CookiesPage() {
  return (
    <LegalPageShell
      currentPath="/cookies"
      title="Cookie & Local Storage Policy"
      subtitle="BriefReady sets zero tracking, analytics, or advertising cookies. Everything saved on your device is strictly functional and stays in your browser."
    >
      <section>
        <h2>1. Zero Tracking Cookies</h2>
        <p>
          BriefReady does <strong>not</strong> use third-party analytics,
          advertising pixels, cross-site tracking cookies, or fingerprinting.
          Because we do not run user accounts or ad trackers, no consent banner
          for behavioral tracking is required.
        </p>
      </section>

      <section>
        <h2>2. Strictly Functional Browser Storage (localStorage)</h2>
        <p>
          To remember your workspace preferences without a server-side account,
          BriefReady uses the following browser <code>localStorage</code> keys:
        </p>
        <ul className="mt-2">
          <li>
            <code>briefready:theme:v1</code> — Stores your chosen theme (
            <code>system</code>, <code>light</code>, or <code>dark</code>).
          </li>
          <li>
            <code>briefready:prefs:v1</code> — Stores workspace defaults (PII
            masking toggle, auto-save toggle, default export format, scope
            profile, email signature, custom risk watchlist, and optional
            webhook URLs).
          </li>
          <li>
            <code>briefready:drafts:v1</code> — Stores up to 8 recent audited
            briefs locally when Auto-Save Drafts is enabled.
          </li>
          <li>
            <code>briefready:byok:v1</code> — Stores your BYOK provider/key{" "}
            <strong>only</strong> if you explicitly enable &ldquo;Remember key
            in browser localStorage&rdquo;.
          </li>
        </ul>
      </section>

      <section>
        <h2>3. Progressive Web App (PWA) Offline Cache</h2>
        <p>
          When you install or open the workspace in a supported browser,
          BriefReady registers a Service Worker (<code>/sw.js</code>) using
          cache <code>briefready-pwa-v1</code> to cache static assets and
          enable the Offline Deterministic Engine when you lose internet
          connectivity.
        </p>
      </section>

      <section>
        <h2>4. Managing &amp; Clearing Local Data</h2>
        <p>
          You can inspect or delete any of these entries via your browser
          developer tools, inside <strong>Settings &rarr; Privacy &amp; Data</strong>,
          or right here with one click:
        </p>
        <div className="mt-4">
          <ClearLocalDataButton />
        </div>
      </section>
    </LegalPageShell>
  );
}
