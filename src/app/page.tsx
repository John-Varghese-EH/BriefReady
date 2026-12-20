import { ArrowUpRight, LockKeyhole, Quote, ShieldCheck } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { BrandMark } from "@/components/BrandMark";
import { GitHubStarPill } from "@/components/GitHubStarPill";
import { LandingPreview } from "@/components/LandingPreview";
import { SiteFooter } from "@/components/SiteFooter";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { GlassPane } from "@/components/liquikit/glass";

const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3099";

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      name: "BriefReady",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web, iOS, Android, macOS, Windows",
      url: APP_URL,
      description:
        "Evidence-first project brief compiler that audits raw client chats and emails, verifies every requirement against verbatim quotes, and flags unconfirmed scope.",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
      },
    },
    {
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "How does BriefReady prevent AI hallucinations in project briefs?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "BriefReady verifies every extracted specification against the exact substring in the client's original message. Any claim without a verbatim quote is automatically downgraded to To be confirmed.",
          },
        },
        {
          "@type": "Question",
          name: "Are client messages or BYOK API keys stored on a server?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "No. BriefReady maintains zero server-side retention, masks emails, phone numbers, and URLs locally in the browser before transmission, and sends BYOK keys only per HTTPS request.",
          },
        },
        {
          "@type": "Question",
          name: "Can I import exported WhatsApp chats?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Yes. BriefReady unpacks WhatsApp .zip and .txt exports locally in the browser, filters by participant, and compiles recent messages directly into the workspace.",
          },
        },
      ],
    },
  ],
};

export default async function HomePage() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
      />
      <div className="sticky top-3 z-30 mx-auto max-w-6xl px-4 sm:px-6">
        <GlassPane
          variant="regular"
          radius={16}
          className="block w-full border border-hairline/80"
          style={{ display: "block", width: "100%" }}
        >
          <header className="flex w-full items-center justify-between px-4 py-2.5 sm:px-5">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-ink focus-visible:ring-2 focus-visible:ring-accent"
            >
              <BrandMark size={30} />
              <span>BriefReady</span>
            </Link>

            <div className="flex items-center gap-2 sm:gap-2.5">
              <GitHubStarPill />
              <ThemeSwitcher />
              <Link
                href="/workspace"
                className="tactile-btn rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-ink hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent"
              >
                Open Workspace
              </Link>
            </div>
          </header>
        </GlassPane>
      </div>

      <main className="mx-auto max-w-6xl px-6 pb-20 pt-14 sm:pt-20">
        <div className="max-w-3xl">
          <h1 className="font-serif text-4xl leading-[1.05] tracking-[-0.02em] text-ink sm:text-6xl">
            Turn vague client messages into verified project briefs.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-ink-secondary sm:text-lg">
            Every confirmed specification is anchored to a verbatim client quote. Anything unstated stays locked as{" "}
            <code className="rounded-md border border-hairline bg-surface px-1.5 py-0.5 font-mono text-sm text-ink">
              To be confirmed
            </code>{" "}
            instead of being guessed.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href="/workspace"
              className="group tactile-btn inline-flex items-center gap-3 rounded-xl bg-accent py-3 pl-5 pr-3.5 text-sm font-medium text-accent-ink hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span>Open Workspace</span>
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-accent-ink/15 transition-transform duration-150 group-hover:scale-105 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </span>
            </Link>
            <span className="text-xs text-ink-muted">
              No login required. Client-side PII masking. Free demo or BYOK.
            </span>
          </div>
        </div>

        <LandingPreview />

        <section
          aria-label="Core Verification Guarantees"
          className="mt-16 grid grid-cols-1 gap-5 md:grid-cols-3"
        >
          <div className="rounded-2xl border border-hairline bg-surface p-6 squircle-card">
            <Quote className="h-5 w-5 text-ink" strokeWidth={1.5} />
            <h2 className="mt-4 text-sm font-semibold text-ink">
              Verbatim Quote Grounding
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
              Every extracted requirement is checked against the exact source message. Unverified claims are automatically downgraded to{" "}
              <code className="font-mono text-ink">To be confirmed</code>.
            </p>
          </div>

          <div className="rounded-2xl border border-hairline bg-surface p-6 squircle-card">
            <ShieldCheck className="h-5 w-5 text-ink" strokeWidth={1.5} />
            <h2 className="mt-4 text-sm font-semibold text-ink">
              Reversible Local PII Scrubber
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
              Emails, phone numbers, and URLs are masked locally before any API call and restored in your browser with exact highlight offsets intact.
            </p>
          </div>

          <div className="rounded-2xl border border-hairline bg-surface p-6 squircle-card">
            <LockKeyhole className="h-5 w-5 text-ink" strokeWidth={1.5} />
            <h2 className="mt-4 text-sm font-semibold text-ink">
              Multi-Provider BYOK &amp; Fallback
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
              Run on the built-in free tier, connect your own Gemini, Groq, or OpenRouter key in-browser, or rely on the Deterministic Engine anytime.
            </p>
          </div>
        </section>

        <section
          aria-label="Frequently Asked Questions"
          className="mt-16 rounded-2xl border border-hairline bg-surface p-6 sm:p-8 squircle-card"
        >
          <h2 className="text-base font-semibold tracking-tight text-ink">
            Frequently Asked Questions
          </h2>
          <dl className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
            <div>
              <dt className="text-xs font-semibold text-ink">
                How are AI hallucinations prevented?
              </dt>
              <dd className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                Every extracted claim is matched against the exact source message. Unverified claims are downgraded to{" "}
                <code className="font-mono text-ink">To be confirmed</code>.
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink">
                Is client data or my API key saved?
              </dt>
              <dd className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                No. Client-side PII masking runs locally in your browser, and nothing is persisted on any server.
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink">
                Can I import WhatsApp .zip exports?
              </dt>
              <dd className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                Yes. Exported <code className="font-mono text-ink">.zip</code>,{" "}
                <code className="font-mono text-ink">.txt</code>, and{" "}
                <code className="font-mono text-ink">.eml</code> threads unpack locally with sender filtering.
              </dd>
            </div>
          </dl>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
