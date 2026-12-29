"use client";

import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Download,
  Globe,
  MonitorDown,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import {
  ArcIcon,
  BraveIcon,
  ChromiumIcon,
  EdgeIcon,
  FirefoxIcon,
  LinuxIcon,
  MacOsIcon,
  OperaIcon,
  WindowsIcon,
  ZenIcon,
} from "@/components/icons/platform-icons";
import {
  APP_VERSION,
  EXTENSION_FIREFOX_ZIP_URL,
  EXTENSION_VERSION,
  EXTENSION_ZIP_URL,
  GITHUB_RELEASES_URL,
  STORE_LISTING_LIVE,
  STORE_URLS,
} from "@/lib/downloads";
import {
  type DetectedBrowser,
  useBrowserDetect,
} from "@/hooks/useBrowserDetect";
import { usePwaInstall } from "@/hooks/usePwaInstall";

interface StoreItem {
  id: Exclude<DetectedBrowser, "other" | "chromium" | "brave">;
  name: string;
  channel: string;
  detail: string;
  href: string;
  isLiveStore: boolean;
  downloadName?: string;
  secondaryZipHref?: string;
  secondaryZipLabel?: string;
  ctaLabel: string;
  tintClass: string;
  Icon: typeof EdgeIcon;
}

const STORE_ITEMS: StoreItem[] = [
  {
    id: "edge",
    name: "Microsoft Edge",
    channel: "Edge Add-ons",
    detail: "Sidebar integration with one-click selection audit and PII masking.",
    href: STORE_URLS.edge,
    isLiveStore: STORE_LISTING_LIVE.edge,
    ctaLabel: "Install from Edge Add-ons",
    tintClass:
      "from-[#0078D4]/10 via-[#33C481]/5 to-transparent [[data-theme=dark]_&]:from-[#28AFEA]/14 [[data-theme=dark]_&]:via-[#33C481]/6",
    Icon: EdgeIcon,
  },
  {
    id: "firefox",
    name: "Mozilla Firefox",
    channel: STORE_LISTING_LIVE.firefox
      ? "Firefox Add-ons (AMO)"
      : "Firefox MV3 Package",
    detail: "Firefox 121+ sidebar panel with zero data collection declared.",
    href: STORE_URLS.firefox,
    isLiveStore: STORE_LISTING_LIVE.firefox,
    downloadName: STORE_LISTING_LIVE.firefox
      ? undefined
      : "briefready-extension-firefox.zip",
    ctaLabel: STORE_LISTING_LIVE.firefox
      ? "Install from Firefox Add-ons"
      : "Download Firefox .zip",
    secondaryZipHref: STORE_LISTING_LIVE.firefox
      ? EXTENSION_FIREFOX_ZIP_URL
      : undefined,
    secondaryZipLabel: STORE_LISTING_LIVE.firefox
      ? "Download Firefox .zip"
      : undefined,
    tintClass:
      "from-[#FF7139]/10 via-[#9059FF]/5 to-transparent [[data-theme=dark]_&]:from-[#FF7139]/14 [[data-theme=dark]_&]:via-[#9059FF]/8",
    Icon: FirefoxIcon,
  },
  {
    id: "opera",
    name: "Opera",
    channel: STORE_LISTING_LIVE.opera ? "Opera Add-ons" : "Chromium MV3 Package",
    detail: "Compact panel designed for side-by-side client chat reviews.",
    href: STORE_URLS.opera,
    isLiveStore: STORE_LISTING_LIVE.opera,
    downloadName: STORE_LISTING_LIVE.opera
      ? undefined
      : "briefready-extension.zip",
    ctaLabel: STORE_LISTING_LIVE.opera
      ? "Install from Opera Add-ons"
      : "Download Opera .zip",
    tintClass:
      "from-[#FF1B2D]/10 via-[#FF4F5E]/4 to-transparent [[data-theme=dark]_&]:from-[#FF1B2D]/14 [[data-theme=dark]_&]:via-[#FF4F5E]/6",
    Icon: OperaIcon,
  },
];

const MANUAL_BROWSER_URLS = [
  { label: "Chrome", url: "chrome://extensions" },
  { label: "Edge", url: "edge://extensions" },
  { label: "Brave", url: "brave://extensions" },
  { label: "Opera", url: "opera://extensions" },
] as const;

const DESKTOP_ROADMAP = [
  {
    id: "macos",
    name: "macOS",
    arch: "Apple Silicon & Intel",
    Icon: MacOsIcon,
  },
  {
    id: "windows",
    name: "Windows",
    arch: "x64",
    Icon: WindowsIcon,
  },
  {
    id: "linux",
    name: "Linux",
    arch: "AppImage & Flatpak",
    Icon: LinuxIcon,
  },
] as const;

const EASE = [0.22, 1, 0.36, 1] as const;

export function DownloadCenter() {
  const detectedBrowser = useBrowserDetect();
  const { status: pwaStatus, isPrompting, promptInstall } = usePwaInstall();
  const [selectedUrlIndex, setSelectedUrlIndex] = useState<number | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [guideOpenMobile, setGuideOpenMobile] = useState(false);
  const [manualPwaHelpOpen, setManualPwaHelpOpen] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const defaultUrlIndex =
    detectedBrowser === "edge"
      ? 1
      : detectedBrowser === "brave"
        ? 2
        : detectedBrowser === "opera"
          ? 3
          : 0;
  const effectiveUrlIndex = selectedUrlIndex ?? defaultUrlIndex;
  const activeBrowserUrl =
    MANUAL_BROWSER_URLS[effectiveUrlIndex] ?? MANUAL_BROWSER_URLS[0];

  const handleCopyExtensionsUrl = async () => {
    const value = activeBrowserUrl.url;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const helper = document.createElement("textarea");
      helper.value = value;
      helper.setAttribute("readonly", "");
      helper.style.position = "fixed";
      helper.style.opacity = "0";
      document.body.appendChild(helper);
      helper.select();
      document.execCommand("copy");
      document.body.removeChild(helper);
    }
    setCopiedUrl(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedUrl(false);
      copyTimerRef.current = null;
    }, 1800);
  };

  const isChromiumOther =
    detectedBrowser === "chromium" || detectedBrowser === "brave";

  return (
    <main className="relative z-10 mx-auto max-w-6xl px-4 pb-8 pt-6 sm:px-6 sm:pb-12 sm:pt-10">
      {/* Section A: Editorial Hero + Compact Live Preview */}
      <section
        aria-label="Downloads overview"
        className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-10"
      >
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: EASE }}
          className="lg:col-span-7"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
              Downloads
            </span>
            <span className="text-hairline" aria-hidden="true">
              /
            </span>
            <a
              href={GITHUB_RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="tactile-btn inline-flex items-center gap-1 rounded-md border border-hairline bg-surface px-2 py-0.5 font-mono text-[11px] tabular-nums text-ink-secondary hover:border-strong hover:text-ink"
            >
              <span>{APP_VERSION}</span>
              <ArrowUpRight className="h-3 w-3" strokeWidth={1.6} aria-hidden="true" />
            </a>
          </div>

          <h1 className="mt-3 font-serif text-4xl leading-[1.04] tracking-tight text-ink sm:text-[3.25rem]">
            Get BriefReady everywhere you scope.
          </h1>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-ink-secondary sm:text-[15px]">
            BriefReady runs in your browser sidebar, installs as a standalone web app, and stays zero-login.
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.44, delay: 0.06, ease: EASE }}
          aria-hidden="true"
          className="hidden lg:col-span-5 lg:block"
        >
          <div className="overflow-hidden rounded-2xl border border-hairline bg-surface p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_18px_50px_-20px_rgba(0,0,0,0.12)] [[data-theme=dark]_&]:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_22px_58px_-20px_rgba(0,0,0,0.65)] squircle-card">
            <div className="flex items-center justify-between border-b border-hairline pb-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <BrandMark size={20} />
                <span>BriefReady</span>
              </div>
              <span className="rounded-md bg-subtle px-2 py-0.5 font-mono text-[10px] text-ink-secondary">
                Side Panel
              </span>
            </div>

            <div className="mt-3.5 flex items-end justify-between gap-4">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                  Readiness
                </div>
                <div className="mt-0.5 text-sm font-semibold text-ink">
                  Conditional Estimate
                </div>
              </div>
              <span className="font-mono text-xl font-semibold tracking-tight tabular-nums text-ink">
                72%
              </span>
            </div>

            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-subtle">
              <div className="h-full w-[72%] rounded-full bg-ink" />
            </div>

            <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-hairline/70 pt-3 font-mono text-[10px] text-ink-secondary">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-[3px] bg-[#D95D39]" />
                  #D95D39
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-[3px] bg-[#1E4D3B]" />
                  #1E4D3B
                </span>
              </div>
              <span className="text-[var(--ev-confirmed-ink)]">4 PII masked</span>
            </div>
          </div>
        </motion.div>
      </section>

      {/* Section B: Official Browser Stores */}
      <section aria-labelledby="extensions-heading" className="mt-9 sm:mt-11">
        <div className="mb-3.5 flex items-baseline justify-between gap-3">
          <h2
            id="extensions-heading"
            className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-muted"
          >
            Browser Extensions
          </h2>
          <span className="font-mono text-[11px] tabular-nums text-ink-muted">
            {EXTENSION_VERSION}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3 md:gap-4">
          {STORE_ITEMS.map((item, idx) => {
            const isDetected = detectedBrowser === item.id;
            const Icon = item.Icon;
            return (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.36, delay: 0.05 + idx * 0.04, ease: EASE }}
                className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border bg-surface p-5 transition-all duration-200 hover:-translate-y-0.5 squircle-card ${
                  isDetected
                    ? "border-[var(--ev-confirmed-border)] shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_18px_46px_-18px_rgba(0,0,0,0.14)] [[data-theme=dark]_&]:shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_20px_52px_-18px_rgba(0,0,0,0.68)]"
                    : "border-hairline hover:border-strong hover:shadow-[0_14px_34px_-18px_rgba(0,0,0,0.14)]"
                }`}
              >
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${item.tintClass} transition-opacity duration-300 ${
                    isDetected ? "opacity-100" : "opacity-55 group-hover:opacity-100"
                  }`}
                />
                <div className="relative z-10">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-hairline bg-canvas transition-transform duration-200 group-hover:scale-105">
                      <Icon className="h-7 w-7" />
                    </div>
                    {isDetected && (
                      <span className="inline-flex items-center rounded-full border border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[var(--ev-confirmed-ink)]">
                        Detected
                      </span>
                    )}
                  </div>

                  <h3 className="mt-4 text-[15px] font-semibold tracking-tight text-ink">
                    {item.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {item.channel}
                  </p>
                  <p className="mt-2.5 text-xs leading-relaxed text-ink-secondary">
                    {item.detail}
                  </p>
                </div>

                <div className="relative z-10 mt-5">
                  <a
                    href={item.href}
                    download={item.downloadName}
                    target={item.isLiveStore ? "_blank" : undefined}
                    rel={item.isLiveStore ? "noopener noreferrer" : undefined}
                    className={`tactile-btn inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg text-xs font-medium focus-visible:ring-2 focus-visible:ring-accent ${
                      isDetected
                        ? "glass-cta bg-accent text-accent-ink hover:opacity-95"
                        : "border border-hairline bg-subtle/75 text-ink hover:border-strong hover:bg-subtle"
                    }`}
                  >
                    {item.isLiveStore ? (
                      <>
                        <span>{item.ctaLabel}</span>
                        <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        <Download className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
                        <span>{item.ctaLabel}</span>
                      </>
                    )}
                  </a>
                  {item.secondaryZipHref && item.secondaryZipLabel ? (
                    <a
                      href={item.secondaryZipHref}
                      download="briefready-extension-firefox.zip"
                      className="mt-2.5 inline-flex w-full items-center justify-center gap-1 text-[11px] font-medium text-ink-muted underline-offset-4 transition-colors hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                    >
                      <Download className="h-3 w-3" strokeWidth={1.6} aria-hidden="true" />
                      <span>{item.secondaryZipLabel}</span>
                    </a>
                  ) : null}
                </div>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Section C: GitHub Releases & Manual Install */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.14, ease: EASE }}
        aria-labelledby="manual-install-heading"
        className={`mt-4 rounded-2xl border bg-surface p-5 sm:p-6 squircle-card ${
          isChromiumOther
            ? "border-[var(--ev-confirmed-border)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
            : "border-hairline"
        }`}
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-hairline bg-canvas shadow-xs">
                <ChromiumIcon className="h-5 w-5" />
              </span>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-hairline bg-canvas shadow-xs">
                <BraveIcon className="h-5 w-5" />
              </span>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-hairline bg-canvas shadow-xs">
                <ArcIcon className="h-5 w-5" />
              </span>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-hairline bg-canvas shadow-xs">
                <ZenIcon className="h-5 w-5" />
              </span>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="manual-install-heading"
                  className="text-[15px] font-semibold tracking-tight text-ink"
                >
                  Chrome, Brave, Arc &amp; Manual Builds
                </h2>
                <span className="rounded-md border border-hairline bg-subtle px-2 py-0.5 font-mono text-[11px] tabular-nums text-ink-secondary">
                  {EXTENSION_VERSION}
                </span>
                {isChromiumOther && (
                  <span className="inline-flex items-center rounded-full border border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[var(--ev-confirmed-ink)]">
                    Detected
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                Download the release archive for direct unpacked loading, changelogs, older builds, or source verification.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 md:shrink-0">
            <a
              href={EXTENSION_ZIP_URL}
              download="briefready-extension.zip"
              className="tactile-btn glass-cta inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-xs font-medium text-accent-ink hover:opacity-95 focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
              <span>Download .zip</span>
            </a>
            <a
              href={GITHUB_RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="tactile-btn inline-flex h-9 items-center gap-1.5 rounded-lg border border-hairline bg-subtle/75 px-3.5 text-xs font-medium text-ink hover:border-strong hover:bg-subtle focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span>GitHub Releases</span>
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Manual Unpacked Install Guide */}
        <div className="mt-5 border-t border-hairline pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setGuideOpenMobile((v) => !v)}
              aria-expanded={guideOpenMobile}
              aria-controls="manual-install-steps"
              className="flex flex-1 items-center justify-between text-left text-xs font-medium text-ink md:pointer-events-none"
            >
              <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-ink-muted">
                Manual Unpacked Install
              </span>
              <ChevronDown
                className={`h-4 w-4 text-ink-muted transition-transform md:hidden ${
                  guideOpenMobile ? "rotate-180" : ""
                }`}
                strokeWidth={1.6}
                aria-hidden="true"
              />
            </button>

            <div
              className={`items-center gap-0.5 rounded-lg border border-hairline bg-canvas p-0.5 ${
                guideOpenMobile ? "inline-flex" : "hidden md:inline-flex"
              }`}
            >
              {MANUAL_BROWSER_URLS.map((entry, idx) => (
                <button
                  key={entry.url}
                  type="button"
                  onClick={() => {
                    setSelectedUrlIndex(idx);
                    setCopiedUrl(false);
                  }}
                  className={`rounded-md px-2.5 py-0.5 font-mono text-[10px] font-medium transition ${
                    effectiveUrlIndex === idx
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {entry.label}
                </button>
              ))}
            </div>
          </div>

          <ol
            id="manual-install-steps"
            className={`mt-3 grid grid-cols-1 gap-2.5 text-xs text-ink-secondary md:grid-cols-2 lg:grid-cols-4 ${
              guideOpenMobile ? "grid" : "hidden md:grid"
            }`}
          >
            <li className="rounded-xl border border-hairline bg-canvas p-3.5">
              <span className="font-mono text-[10px] font-semibold text-ink-muted">
                01
              </span>
              <p className="mt-1.5 leading-relaxed text-ink">
                Download and extract the <code className="font-mono text-[11px]">.zip</code> archive above (or from GitHub Releases).
              </p>
            </li>

            <li className="rounded-xl border border-hairline bg-canvas p-3.5">
              <span className="font-mono text-[10px] font-semibold text-ink-muted">
                02
              </span>
              <p className="mt-1.5 leading-relaxed text-ink">
                Open your extensions page:
              </p>
              <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 font-mono text-[11px] text-ink">
                <code className="truncate">{activeBrowserUrl.url}</code>
                <button
                  type="button"
                  onClick={handleCopyExtensionsUrl}
                  aria-label={`Copy ${activeBrowserUrl.url} URL`}
                  className="tactile-btn inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 font-sans text-[10px] font-medium text-ink-secondary hover:bg-subtle hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="h-3 w-3 text-[var(--ev-confirmed-ink)]" strokeWidth={1.8} aria-hidden="true" />
                      <span className="text-[var(--ev-confirmed-ink)]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" strokeWidth={1.6} aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </li>

            <li className="rounded-xl border border-hairline bg-canvas p-3.5">
              <span className="font-mono text-[10px] font-semibold text-ink-muted">
                03
              </span>
              <p className="mt-1.5 leading-relaxed text-ink">
                Enable <strong className="font-semibold">Developer mode</strong> in the top-right corner.
              </p>
            </li>

            <li className="rounded-xl border border-hairline bg-canvas p-3.5">
              <span className="font-mono text-[10px] font-semibold text-ink-muted">
                04
              </span>
              <p className="mt-1.5 leading-relaxed text-ink">
                Click <strong className="font-semibold">Load unpacked</strong> and select the extracted folder.
              </p>
            </li>
          </ol>
        </div>
      </motion.section>

      {/* Section D: Install Web App (PWA) */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.2, ease: EASE }}
        aria-labelledby="pwa-heading"
        className="mt-4 rounded-2xl border border-hairline bg-surface p-5 sm:p-6 squircle-card"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-hairline bg-canvas text-ink">
              <MonitorDown className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
            </div>
            <div>
              <h2
                id="pwa-heading"
                className="text-[15px] font-semibold tracking-tight text-ink"
              >
                Web App (PWA)
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                Standalone window, offline shell support, no app store required.
              </p>
            </div>
          </div>

          <div className="shrink-0">
            {pwaStatus === "installed" ? (
              <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] px-3.5 text-xs font-medium text-[var(--ev-confirmed-ink)]">
                <Check className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                <span>Installed</span>
              </span>
            ) : pwaStatus === "installable" ? (
              <button
                type="button"
                disabled={isPrompting}
                onClick={promptInstall}
                className="tactile-btn glass-cta inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-xs font-medium text-accent-ink hover:opacity-95 disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
                <span>{isPrompting ? "Opening prompt..." : "Install Web App"}</span>
              </button>
            ) : (
              <button
                type="button"
                aria-expanded={manualPwaHelpOpen}
                onClick={() => setManualPwaHelpOpen((v) => !v)}
                className="tactile-btn inline-flex h-9 items-center gap-2 rounded-lg border border-hairline bg-subtle/75 px-3.5 text-xs font-medium text-ink hover:border-strong hover:bg-subtle focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Globe className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.6} aria-hidden="true" />
                <span>How to install</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-ink-muted transition-transform ${
                    manualPwaHelpOpen ? "rotate-180" : ""
                  }`}
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
              </button>
            )}
          </div>
        </div>

        <AnimatePresence initial={false}>
          {pwaStatus === "unsupported" && manualPwaHelpOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: EASE }}
              className="overflow-hidden"
            >
              <div className="mt-4 rounded-xl border border-hairline bg-canvas px-4 py-3 text-xs leading-relaxed text-ink-secondary">
                <ol className="list-decimal space-y-1 pl-4 text-ink">
                  <li>Open the browser menu or Share icon in the address bar.</li>
                  <li>
                    Select <strong className="font-semibold">Add to Home Screen</strong> or{" "}
                    <strong className="font-semibold">Install App</strong>.
                  </li>
                </ol>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>

      {/* Section E: Desktop Apps (Roadmap Strip) */}
      <section aria-labelledby="desktop-heading" className="mt-8 sm:mt-10">
        <div className="mb-3 flex items-center gap-2.5">
          <h2
            id="desktop-heading"
            className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-muted"
          >
            Desktop Applications
          </h2>
          <span className="rounded-md border border-hairline bg-subtle px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-ink-muted">
            Planned
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {DESKTOP_ROADMAP.map(({ id, name, arch, Icon }) => (
            <a
              key={id}
              href={GITHUB_RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-3 rounded-xl border border-hairline/80 bg-surface/65 px-4 py-3 text-ink-secondary opacity-80 transition hover:border-strong hover:opacity-100 focus-visible:ring-2 focus-visible:ring-accent"
            >
              <div className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0 text-ink-muted" />
                <div>
                  <div className="text-xs font-semibold text-ink">{name}</div>
                  <div className="text-[11px] text-ink-muted">{arch}</div>
                </div>
              </div>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" strokeWidth={1.6} aria-hidden="true" />
            </a>
          ))}
        </div>
      </section>

      {/* Section F: Trademark Attribution */}
      <p className="mt-10 border-t border-hairline/70 pt-5 text-xs leading-relaxed text-ink-muted">
        Microsoft Edge is a trademark of Microsoft Corporation. Firefox is a trademark of the Mozilla Foundation. Opera is a trademark of Opera Norway AS. Chrome is a trademark of Google LLC. Brave is a trademark of Brave Software, Inc. Arc is a trademark of The Browser Company of New York Inc. Zen Browser is a trademark of the Zen Browser project contributors. GitHub is a trademark of GitHub, Inc. macOS is a trademark of Apple Inc. Windows is a trademark of Microsoft Corporation. Linux is a registered trademark of Linus Torvalds. All trademarks are the property of their respective owners and do not imply endorsement.
      </p>
    </main>
  );
}
