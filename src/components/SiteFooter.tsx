"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "./BrandMark";
import { ThemeSwitcher } from "./ThemeSwitcher";

export function SiteFooter({ githubPill }: { githubPill?: ReactNode }) {
  const year = new Date().getFullYear();

  return (
    <footer className="no-print relative z-10 mx-auto max-w-6xl px-4 pb-6 pt-4 sm:px-6 sm:pb-10 sm:pt-8">
      <div className="rounded-[26px] border border-hairline/90 bg-surface/75 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_20px_60px_-16px_rgba(0,0,0,0.08)] [[data-theme=dark]_&]:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_24px_70px_-16px_rgba(0,0,0,0.6)] backdrop-blur-2xl sm:p-8 squircle-card">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:gap-10">
          <div className="md:col-span-5">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-ink focus-visible:ring-2 focus-visible:ring-accent"
            >
              <BrandMark size={28} />
              <span>BriefReady</span>
            </Link>
            <p className="mt-2.5 max-w-sm text-xs leading-relaxed text-ink-secondary line-clamp-2 sm:mt-3 sm:line-clamp-none">
              Evidence-first project brief compiler for freelancers and studios. Every confirmed specification is anchored to a verbatim client receipt, and unstated details stay locked as{" "}
              <code className="font-mono text-ink">To be confirmed</code>.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5 sm:mt-5">
              {githubPill}
              <Link
                href="/workspace"
                className="tactile-btn inline-flex h-8 items-center rounded-lg bg-accent px-3.5 text-xs font-medium text-accent-ink hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent"
              >
                Open Workspace
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 sm:gap-8 md:col-span-7">
            <div>
              <h3 className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                Workspace
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs text-ink-secondary sm:mt-3 sm:space-y-2.5">
                <li>
                  <Link href="/workspace" className="transition hover:text-ink">
                    Launch Scope Audit
                  </Link>
                </li>
                <li>
                  <Link
                    href="/workspace?sample=bakery"
                    className="transition hover:text-ink"
                  >
                    Bakery Website Brief
                  </Link>
                </li>
                <li>
                  <Link
                    href="/workspace?sample=campus-app"
                    className="transition hover:text-ink"
                  >
                    Mobile App Brief
                  </Link>
                </li>
                <li>
                  <Link
                    href="/workspace?sample=marketplace-trap"
                    className="transition hover:text-ink"
                  >
                    Contradiction Trap
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                Verification
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs text-ink-secondary sm:mt-3 sm:space-y-2.5">
                <li>
                  <a href="#live-preview" className="transition hover:text-ink">
                    Verbatim Quote Grounding
                  </a>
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
                    Commercial Risk Buffer
                  </Link>
                </li>
              </ul>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <h3 className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                Connectors
              </h3>
              <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-ink-secondary sm:mt-3 sm:block sm:space-y-2.5">
                <li>
                  <Link href="/workspace" className="transition hover:text-ink">
                    Gemini, Groq &amp; OpenRouter
                  </Link>
                </li>
                <li>
                  <Link href="/workspace" className="transition hover:text-ink">
                    WhatsApp &amp; Email Handoff
                  </Link>
                </li>
                <li>
                  <Link href="/workspace" className="transition hover:text-ink">
                    Slack &amp; Discord Webhooks
                  </Link>
                </li>
                <li>
                  <Link href="/workspace" className="transition hover:text-ink">
                    Markdown, Jira &amp; PDF
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col items-start justify-between gap-3 border-t border-hairline/80 pt-4 text-xs text-ink-muted sm:mt-8 sm:flex-row sm:items-center sm:gap-4 sm:pt-5">
          <div className="flex flex-wrap items-center gap-3">
            <span>&copy; {year} BriefReady</span>
            <span>&middot;</span>
            <span>Zero server-side message retention</span>
          </div>
          <ThemeSwitcher />
        </div>
      </div>
    </footer>
  );
}
