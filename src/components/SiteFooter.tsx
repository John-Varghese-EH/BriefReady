"use client";

import { Download } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "./BrandMark";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { WorkspaceLink } from "./WorkspaceTransition";

export function SiteFooter({ githubPill }: { githubPill?: ReactNode }) {
  const year = new Date().getFullYear();

  return (
    <footer className="no-print relative z-10 mx-auto max-w-6xl px-4 pb-6 pt-4 sm:px-6 sm:pb-10 sm:pt-8">
      <div className="rounded-2xl border border-hairline/90 bg-surface/92 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_20px_60px_-16px_rgba(0,0,0,0.08)] [[data-theme=dark]_&]:bg-surface/90 [[data-theme=dark]_&]:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_24px_70px_-16px_rgba(0,0,0,0.6)] sm:rounded-[26px] sm:p-8 squircle-card">
        <div className="grid grid-cols-1 gap-7 md:grid-cols-12 md:gap-10">
          <div className="md:col-span-5">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-ink focus-visible:ring-2 focus-visible:ring-accent"
            >
              <BrandMark size={28} />
              <span>BriefReady</span>
            </Link>
            <p className="mt-3 max-w-sm text-xs leading-relaxed text-ink-secondary">
              Evidence-first project brief compiler for freelancers and studios. Every confirmed specification is anchored to a verbatim client receipt, and unstated details stay locked as{" "}
              <code className="whitespace-nowrap font-mono text-ink">To be confirmed</code>.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5 sm:mt-5">
              {githubPill}
              <WorkspaceLink
                href="/workspace"
                className="tactile-btn glass-cta inline-flex h-8 items-center rounded-lg bg-accent px-3.5 text-xs font-medium text-accent-ink hover:opacity-95 focus-visible:ring-2 focus-visible:ring-accent"
              >
                Open Workspace
              </WorkspaceLink>
              <WorkspaceLink
                href="/download"
                className="tactile-btn hidden h-8 items-center gap-1.5 rounded-lg border border-hairline bg-surface/90 px-3 text-xs font-medium text-ink hover:border-strong focus-visible:ring-2 focus-visible:ring-accent md:inline-flex"
              >
                <Download className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.6} />
                <span>Download</span>
              </WorkspaceLink>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-5 gap-y-6 border-t border-hairline/70 pt-6 sm:grid-cols-3 sm:gap-8 sm:border-t-0 sm:pt-0 md:col-span-7">
            <div>
              <h3 className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted sm:text-[11px]">
                Workspace
              </h3>
              <ul className="mt-2.5 space-y-2 text-xs text-ink-secondary sm:mt-3 sm:space-y-2.5">
                <li>
                  <WorkspaceLink href="/workspace" className="transition hover:text-ink">
                    Launch Scope Audit
                  </WorkspaceLink>
                </li>
                <li>
                  <WorkspaceLink
                    href="/workspace?sample=aurora-weddings"
                    className="transition hover:text-ink"
                  >
                    Aurora Weddings Brief
                  </WorkspaceLink>
                </li>
                <li>
                  <WorkspaceLink
                    href="/workspace?sample=bakery"
                    className="transition hover:text-ink"
                  >
                    Bakery Website Brief
                  </WorkspaceLink>
                </li>
                <li>
                  <WorkspaceLink
                    href="/workspace?sample=campus-app"
                    className="transition hover:text-ink"
                  >
                    Mobile App Brief
                  </WorkspaceLink>
                </li>
                <li>
                  <WorkspaceLink
                    href="/workspace?sample=marketplace-trap"
                    className="transition hover:text-ink"
                  >
                    Contradiction Trap
                  </WorkspaceLink>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted sm:text-[11px]">
                Product
              </h3>
              <ul className="mt-2.5 space-y-2 text-xs text-ink-secondary sm:mt-3 sm:space-y-2.5">
                <li>
                  <Link href="/#live-preview" className="transition hover:text-ink">
                    Quote Grounding
                  </Link>
                </li>
                <li>
                  <Link href="/workspace" className="transition hover:text-ink">
                    Local PII Protection
                  </Link>
                </li>
                <li>
                  <Link href="/workspace" className="transition hover:text-ink">
                    WhatsApp .zip Importer
                  </Link>
                </li>
                <li>
                  <Link href="/workspace" className="transition hover:text-ink">
                    Slack &amp; Discord Hooks
                  </Link>
                </li>
                <li>
                  <WorkspaceLink href="/download" className="transition hover:text-ink">
                    Downloads &amp; Extension
                  </WorkspaceLink>
                </li>
              </ul>
            </div>

            <div className="col-span-2 border-t border-hairline/60 pt-5 sm:col-span-1 sm:border-t-0 sm:pt-0">
              <h3 className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted sm:text-[11px]">
                Legal &amp; Trust
              </h3>
              <ul className="mt-2.5 grid grid-cols-2 gap-x-5 gap-y-2 text-xs text-ink-secondary sm:mt-3 sm:block sm:space-y-2.5">
                <li>
                  <Link href="/privacy" className="transition hover:text-ink">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/terms" className="transition hover:text-ink">
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link href="/cookies" className="transition hover:text-ink">
                    Cookie Policy
                  </Link>
                </li>
                <li>
                  <Link href="/disclaimer" className="transition hover:text-ink">
                    AI Disclaimer
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between gap-3 border-t border-hairline/80 pt-4 text-[11px] text-ink-muted sm:mt-8 sm:gap-4 sm:pt-5 sm:text-xs">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>&copy; {year} BriefReady</span>
            <span>&middot;</span>
            <span>Zero server-side retention</span>
            <span className="hidden sm:inline">&middot;</span>
            <Link href="/privacy" className="hidden transition hover:text-ink sm:inline">
              Privacy
            </Link>
            <span className="hidden sm:inline">&middot;</span>
            <Link href="/terms" className="hidden transition hover:text-ink sm:inline">
              Terms
            </Link>
            <span className="hidden sm:inline">&middot;</span>
            <Link href="/disclaimer" className="hidden transition hover:text-ink sm:inline">
              Disclaimer
            </Link>
          </div>
          <div className="shrink-0">
            <ThemeSwitcher />
          </div>
        </div>
      </div>
    </footer>
  );
}
