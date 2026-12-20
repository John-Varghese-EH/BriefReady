import { ArrowUpRight, Download, Puzzle } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { FeatureShowcaseCards } from "@/components/FeatureShowcaseCards";
import { getAppUrl } from "@/domain/app-url";
import { GitHubStarPill } from "@/components/GitHubStarPill";
import { LandingFaq } from "@/components/LandingFaq";
import { LandingHeroPreview } from "@/components/LandingHeroPreview";
import { LandingNavbar } from "@/components/LandingNavbar";
import { SiteFooter } from "@/components/SiteFooter";

const APP_URL = getAppUrl();

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${APP_URL}/#organization`,
      name: "Zekoy Labs",
      url: APP_URL,
      logo: `${APP_URL}/icon.svg`,
      sameAs: ["https://github.com/John-Varghese-EH/BriefReady"],
    },
    {
      "@type": "WebSite",
      "@id": `${APP_URL}/#website`,
      name: "BriefReady",
      url: APP_URL,
      inLanguage: "en-US",
      publisher: { "@id": `${APP_URL}/#organization` },
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${APP_URL}/#app`,
      name: "BriefReady",
      applicationCategory: "BusinessApplication",
      applicationSubCategory: "Project Brief Compiler & Scope Auditor",
      operatingSystem: "Web, iOS, Android, macOS, Windows",
      browserRequirements: "Requires JavaScript. Modern Chromium, Safari, or Firefox.",
      url: APP_URL,
      publisher: { "@id": `${APP_URL}/#organization` },
      author: {
        "@type": "Person",
        name: "John Varghese",
        sameAs: ["https://github.com/John-Varghese-EH"],
      },
      description:
        "Evidence-first project brief compiler that audits raw client chats, emails, screenshots, and voice notes, verifies every requirement against verbatim quotes, detects scope drift, and protects PII locally.",
      featureList: [
        "Verbatim quote grounding with automatic downgrade of unverified claims",
        "Hybrid dual-engine verification (LLM + offline deterministic scanner)",
        "Client-side PII masking for emails, phones, URLs, and addresses with per-item API allowlist",
        "Scope drift and Change Order comparison mode",
        "Zero-server shareable proof links using URL fragments",
        "Structural design token detection for colors, fonts, and UI components",
        "WhatsApp .zip, .txt, .md, .eml, and .json local import",
        "Voice dictation, Whisper audio transcription, and Gemini Vision screenshot OCR",
        "Manifest V3 Side Panel browser extension",
      ],
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
      },
    },
    {
      "@type": "HowTo",
      name: "How to compile a verified project brief from a client message",
      description:
        "Convert a vague client WhatsApp chat or email into a quote-grounded project brief in three steps.",
      step: [
        {
          "@type": "HowToStep",
          position: 1,
          name: "Capture or import the client message",
          text: "Paste raw text, import a WhatsApp .zip/.txt export, dictate with your microphone, upload a voice note or screenshot, or send text from the BriefReady browser extension.",
        },
        {
          "@type": "HowToStep",
          position: 2,
          name: "Protect PII and audit scope",
          text: "Keep emails, phone numbers, links, and addresses masked locally (or review individual API permissions) and run the hybrid verifier to anchor every requirement to a verbatim quote.",
        },
        {
          "@type": "HowToStep",
          position: 3,
          name: "Resolve gaps and send clarifications",
          text: "Review the 6-pillar Readiness Score, edit locked To be confirmed items, compare follow-up messages for scope drift, and copy P0 questions or a zero-server Proof Link.",
        },
      ],
    },
    {
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "How are AI hallucinations prevented?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Every extracted specification is checked verbatim against the raw client message. Any claim without an exact substring match is automatically downgraded to To be confirmed.",
          },
        },
        {
          "@type": "Question",
          name: "Is client data or my API key ever saved?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "No. Emails, phone numbers, URLs, and labeled addresses are masked locally in your browser before analysis, and optional BYOK keys are sent only per HTTPS request with zero server-side logging or retention.",
          },
        },
        {
          "@type": "Question",
          name: "Can I import exported WhatsApp chats?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Yes. Exported .zip, .txt, .md, .eml, and .json threads unpack locally in your browser with sender filtering so you can compile multi-message client threads in seconds.",
          },
        },
        {
          "@type": "Question",
          name: "What happens if the free-tier API hits a rate limit?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "BriefReady automatically degrades to its deterministic Stage 1 scanner, scored budget detector, and structural design-token extractor so your workspace never stalls.",
          },
        },
        {
          "@type": "Question",
          name: "How does Scope Drift & Change Order Mode work?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Open Compare Scope Drift on any compiled brief and paste a follow-up client message. BriefReady highlights new capabilities, third-party integrations, deadline shifts, budget changes, and design tokens outside your baseline and generates a copy-ready Change Order reply.",
          },
        },
        {
          "@type": "Question",
          name: "Can I share a compiled brief without creating an account?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Yes. Click Share Proof Link to encode a compact snapshot directly inside the URL fragment (#brief=...). Nothing is uploaded to a database.",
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
        className="pointer-events-none absolute inset-x-0 top-0 h-[460px] overflow-hidden sm:h-[760px]"
        style={{
          maskImage: "linear-gradient(to bottom, black 82%, transparent 100%)",
          WebkitMaskImage:
            "linear-gradient(to bottom, black 82%, transparent 100%)",
        }}
      >
        <video
          autoPlay
          muted
          loop
          playsInline
          className="h-full w-full object-cover object-top opacity-100 sm:object-center [[data-theme=dark]_&]:opacity-35"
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

      <main className="relative z-10 mx-auto max-w-6xl px-4 pb-12 pt-10 sm:px-6 sm:pb-20 sm:pt-16">
        <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
          <h1 className="font-serif text-[2.35rem] leading-[1.05] tracking-[-0.025em] text-ink sm:text-6xl lg:text-[4.75rem] [[data-theme=dark]_&]:[text-shadow:0_2px_24px_rgba(0,0,0,0.9)]">
            Turn vague client chats into{" "}
            <span className="italic">verified</span> project briefs.
          </h1>
          <p className="mt-5 max-w-[340px] text-[15px] leading-[1.65] text-ink-secondary sm:max-w-2xl sm:text-lg [[data-theme=dark]_&]:[text-shadow:0_1px_16px_rgba(0,0,0,0.9)]">
            Every confirmed specification is anchored to a verbatim client quote. Anything unstated stays locked as{" "}
            <code className="whitespace-nowrap rounded-md border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[13px] text-ink sm:text-sm">
              To be confirmed
            </code>{" "}
            instead of being guessed.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3 sm:mt-7">
            <Link
              href="/workspace"
              className="group tactile-btn inline-flex h-11 items-center gap-3 rounded-xl bg-accent pl-5 pr-3 text-sm font-medium text-accent-ink shadow-[0_10px_28px_-8px_rgba(0,0,0,0.35)] hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent md:shadow-none"
            >
              <span>Open Workspace</span>
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-accent-ink/15 transition-transform duration-150 group-hover:scale-105 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </span>
            </Link>
            <a
              href="/downloads/briefready-extension.zip"
              download="briefready-extension.zip"
              className="group tactile-btn hidden h-11 items-center gap-2 rounded-xl border border-hairline bg-surface px-5 text-sm font-medium text-ink hover:border-strong focus-visible:ring-2 focus-visible:ring-accent md:inline-flex"
            >
              <Download
                className="h-4 w-4 text-ink-secondary transition-transform duration-150 group-hover:translate-y-0.5"
                strokeWidth={1.6}
              />
              <span>Download Extension</span>
            </a>
          </div>
          <p className="mt-4 inline-block rounded-full bg-canvas/75 px-3 py-1 text-[11px] font-medium text-ink-secondary backdrop-blur-sm sm:mt-3 sm:text-xs [[data-theme=dark]_&]:bg-canvas/55 [[data-theme=dark]_&]:text-ink/85">
            No login required · Local PII guard · Free or BYOK
          </p>
        </div>

        <LandingHeroPreview />

        <FeatureShowcaseCards />

        <section
          id="extension"
          aria-label="Browser Extension Download"
          className="mt-12 rounded-[26px] border border-hairline/90 bg-surface/75 p-5 backdrop-blur-2xl squircle-card shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_20px_60px_-16px_rgba(0,0,0,0.08)] [[data-theme=dark]_&]:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_24px_70px_-16px_rgba(0,0,0,0.6)] sm:mt-16 sm:p-8"
        >
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                <Puzzle className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>Side Panel Extension</span>
              </div>
              <h2 className="mt-1.5 font-display text-2xl tracking-tight text-ink sm:text-[1.75rem]">
                Audit client chats without leaving the tab
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-ink-secondary sm:text-[13px]">
                Highlight any message in WhatsApp Web, Gmail, Slack, Upwork, or Fiverr, right-click, and run the local scanner inside a Chromium Side Panel. Masks PII before any handoff to the workspace.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2 font-mono text-[10px] text-ink-muted">
                <span className="rounded-md border border-hairline bg-subtle/70 px-2 py-0.5">
                  Manifest V3
                </span>
                <span className="rounded-md border border-hairline bg-subtle/70 px-2 py-0.5">
                  Chrome / Edge / Brave
                </span>
                <span className="rounded-md border border-hairline bg-subtle/70 px-2 py-0.5">
                  Zero tracking
                </span>
              </div>
            </div>

            <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto">
              <a
                href="/downloads/briefready-extension.zip"
                download="briefready-extension.zip"
                className="group tactile-btn inline-flex h-11 items-center justify-center gap-2.5 rounded-xl bg-accent px-5 text-sm font-medium text-accent-ink hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Download className="h-4 w-4 transition-transform duration-150 group-hover:translate-y-0.5" strokeWidth={1.75} />
                <span>Download Extension</span>
              </a>
              <span className="text-center font-mono text-[10px] text-ink-muted">
                Unzip and load unpacked in chrome://extensions
              </span>
            </div>
          </div>
        </section>

        <LandingFaq />
      </main>

      <SiteFooter githubPill={<GitHubStarPill />} />
    </div>
  );
}
