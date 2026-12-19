"use client";

import Link from "next/link";
import { BrandMark } from "./BrandMark";
import { ThemeSwitcher } from "./ThemeSwitcher";

export function SiteFooter() {
  return (
    <footer className="no-print border-t border-hairline bg-surface">
      <div className="mx-auto max-w-6xl px-6 py-12">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 text-sm font-semibold tracking-tight text-ink"
            >
              <BrandMark size={24} />
              <span>BriefReady</span>
            </Link>
            <p className="mt-3 max-w-sm text-xs leading-relaxed text-ink-secondary">
              Evidence-first project brief compiler for freelancers and studios. Every confirmed specification is anchored to a verbatim client receipt, and every unstated detail stays locked as{" "}
              <code className="font-mono text-ink">To be confirmed</code>.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Workspace
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-ink-secondary">
                <li>
                  <Link href="/workspace" className="hover:text-ink">
                    Launch Scope Lens
                  </Link>
                </li>
                <li>
                  <Link
                    href="/workspace?sample=bakery"
                    className="hover:text-ink"
                  >
                    Bakery Website Audit
                  </Link>
                </li>
                <li>
                  <Link
                    href="/workspace?sample=campus-app"
                    className="hover:text-ink"
                  >
                    Mobile App Audit
                  </Link>
                </li>
                <li>
                  <Link
                    href="/workspace?sample=marketplace-trap"
                    className="hover:text-ink"
                  >
                    Contradiction Detector
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Architecture
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-ink-secondary">
                <li>Verbatim Quote Grounding</li>
                <li>Reversible PII Scrubber</li>
                <li>WhatsApp .zip Importer</li>
                <li>Commercial Risk Buffer</li>
              </ul>
            </div>

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Connectors
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-ink-secondary">
                <li>Gemini, Groq &amp; OpenRouter</li>
                <li>WhatsApp Direct &amp; Email</li>
                <li>Slack &amp; Discord Webhooks</li>
                <li>Markdown, Jira &amp; Print PDF</li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-6 text-xs text-ink-muted">
          <div className="flex flex-wrap items-center gap-3">
            <span>&copy; {new Date().getFullYear()} BriefReady</span>
            <span>&middot;</span>
            <span>Zero server-side message retention</span>
          </div>
          <ThemeSwitcher />
        </div>
      </div>
    </footer>
  );
}
