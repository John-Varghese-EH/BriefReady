import { ArrowUpRight, LockKeyhole, Quote, ShieldCheck } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { GitHubStarPill } from "@/components/GitHubStarPill";
import { LandingHeroPreview } from "@/components/LandingHeroPreview";
import { LandingNavbar } from "@/components/LandingNavbar";
import { SiteFooter } from "@/components/SiteFooter";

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
    <div className="relative min-h-screen overflow-x-clip bg-canvas text-ink">
      {/* Hero video with subtle bottom-edge fade into canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[760px] overflow-hidden"
        style={{
          maskImage: "linear-gradient(to bottom, black 86%, transparent 100%)",
          WebkitMaskImage:
            "linear-gradient(to bottom, black 86%, transparent 100%)",
        }}
      >
        <video
          autoPlay
          muted
          loop
          playsInline
          className="h-full w-full object-cover opacity-100 [[data-theme=dark]_&]:opacity-35"
        >
          <source
            src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260319_015952_e1deeb12-8fb7-4071-a42a-60779fc64ab6.mp4"
            type="video/mp4"
          />
        </video>
      </div>

      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
      />
      <LandingNavbar githubPill={<GitHubStarPill />} />

      <main className="relative z-10 mx-auto max-w-6xl px-6 pb-20 pt-12 sm:pt-16">
        <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
          <h1 className="font-serif text-4xl leading-[1.02] tracking-[-0.025em] text-ink sm:text-6xl lg:text-[4.75rem] [[data-theme=dark]_&]:[text-shadow:0_2px_24px_rgba(0,0,0,0.9)]">
            Turn vague client chats into{" "}
            <span className="italic">verified</span> project briefs.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-ink-secondary sm:text-lg [[data-theme=dark]_&]:[text-shadow:0_1px_16px_rgba(0,0,0,0.9)]">
            Every confirmed specification is anchored to a verbatim client quote. Anything unstated stays locked as{" "}
            <code className="rounded-md border border-hairline bg-surface px-1.5 py-0.5 font-mono text-sm text-ink">
              To be confirmed
            </code>{" "}
            instead of being guessed.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/workspace"
              className="group tactile-btn inline-flex items-center gap-3 rounded-xl bg-accent py-3 pl-5 pr-3.5 text-sm font-medium text-accent-ink hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span>Open Workspace</span>
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-accent-ink/15 transition-transform duration-150 group-hover:scale-105 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </span>
            </Link>
            <a
              href="#live-preview"
              className="tactile-btn inline-flex items-center gap-2 rounded-xl border border-hairline bg-surface px-4 py-3 text-sm font-medium text-ink hover:border-strong focus-visible:ring-2 focus-visible:ring-accent"
            >
              Inspect Live Demo
            </a>
          </div>
          <p className="mt-3 text-xs text-ink-muted [[data-theme=dark]_&]:[text-shadow:0_1px_12px_rgba(0,0,0,0.9)]">
            No login required. Client-side PII protection. Free tier or BYOK.
          </p>
        </div>

        <LandingHeroPreview />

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

      <SiteFooter githubPill={<GitHubStarPill />} />
    </div>
  );
}
