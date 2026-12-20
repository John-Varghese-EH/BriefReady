import Link from "next/link";
import type { ReactNode } from "react";
import { GitHubStarPill } from "./GitHubStarPill";
import { LandingNavbar } from "./LandingNavbar";
import { SiteFooter } from "./SiteFooter";

const LEGAL_NAV = [
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/terms", label: "Terms of Service" },
  { href: "/cookies", label: "Cookie & Storage Policy" },
  { href: "/disclaimer", label: "AI & Quote Disclaimer" },
] as const;

interface LegalPageShellProps {
  currentPath: "/privacy" | "/terms" | "/cookies" | "/disclaimer";
  title: string;
  subtitle: string;
  lastUpdated?: string;
  children: ReactNode;
}

export function LegalPageShell({
  currentPath,
  title,
  subtitle,
  lastUpdated = "December 20, 2026",
  children,
}: LegalPageShellProps) {
  return (
    <div className="relative min-h-screen overflow-x-clip bg-canvas text-ink">
      <LandingNavbar githubPill={<GitHubStarPill />} />

      <main className="relative z-10 mx-auto max-w-4xl px-4 pb-12 pt-6 sm:px-6 sm:pb-16 sm:pt-10">
        <div className="mb-6 flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
          <Link href="/" className="hover:text-ink hover:underline">
            Home
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-ink">Legal</span>
          <span aria-hidden="true">/</span>
          <span className="font-medium text-ink">{title}</span>
        </div>

        <nav
          aria-label="Legal documents"
          className="mb-6 flex flex-wrap gap-2"
        >
          {LEGAL_NAV.map((item) => {
            const active = item.href === currentPath;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`tactile-btn rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "border-accent bg-accent text-accent-ink"
                    : "border-hairline bg-surface/80 text-ink-secondary hover:border-strong hover:text-ink"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <article className="rounded-[26px] border border-hairline/90 bg-surface/85 p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_20px_60px_-16px_rgba(0,0,0,0.08)] [[data-theme=dark]_&]:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_24px_70px_-16px_rgba(0,0,0,0.6)] backdrop-blur-2xl sm:p-10 squircle-card">
          <header className="border-b border-hairline pb-6">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
              Last Updated: {lastUpdated}
            </p>
            <h1 className="mt-2 font-serif text-3xl tracking-tight text-ink sm:text-4xl">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
              {subtitle}
            </p>
          </header>

          <div className="mt-8 space-y-8 text-sm leading-relaxed text-ink-secondary [&_h2]:mb-2.5 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-ink [&_strong]:font-semibold [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_code]:rounded [&_code]:border [&_code]:border-hairline [&_code]:bg-subtle [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_code]:text-ink">
            {children}
          </div>
        </article>
      </main>

      <SiteFooter githubPill={<GitHubStarPill />} />
    </div>
  );
}
