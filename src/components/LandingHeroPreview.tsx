"use client";

import {
  CheckCircle2,
  FileCheck2,
  MessageSquareText,
  Plug,
  Search,
  ShieldCheck,
} from "lucide-react";
import { motion } from "motion/react";
import { BrandMark } from "./BrandMark";
import { LandingPreview } from "./LandingPreview";

const SIDEBAR_ITEMS = [
  { label: "Scope Audit", Icon: FileCheck2, active: true },
  { label: "Editable Brief", Icon: CheckCircle2, active: false },
  { label: "Client Questions", Icon: MessageSquareText, active: false, badge: "P0" },
  { label: "PII Protection", Icon: ShieldCheck, active: false },
  { label: "Connectors", Icon: Plug, active: false },
];

export function LandingHeroPreview() {
  return (
    <motion.div
      id="live-preview"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
      className="mt-10 w-full rounded-2xl border border-hairline bg-surface/80 p-3.5 shadow-[0_24px_70px_-16px_rgba(0,0,0,0.12)] [[data-theme=dark]_&]:shadow-[0_28px_80px_-16px_rgba(0,0,0,0.65)] backdrop-blur-md md:mt-10 md:rounded-[26px] md:border-hairline/90 md:p-3 squircle-card"
    >
      <div className="overflow-hidden rounded-xl border border-hairline bg-surface md:rounded-[14px]">
        {/* SaaS App Window Top Chrome */}
        <div className="hidden items-center justify-between gap-3 border-b border-hairline bg-subtle/60 px-4 py-2.5 md:flex">
          <div className="flex items-center gap-2.5">
            <BrandMark size={20} />
            <span className="text-xs font-semibold tracking-tight text-ink">
              BriefReady
            </span>
            <span className="hidden rounded border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted sm:inline">
              Workspace
            </span>
          </div>

          <div className="hidden items-center gap-2 rounded-lg border border-hairline bg-surface px-3 py-1 text-[11px] text-ink-muted sm:flex">
            <Search className="h-3 w-3" strokeWidth={1.5} />
            <span>Search requirements or quotes...</span>
            <kbd className="ml-4 rounded bg-subtle px-1 py-0.5 font-mono text-[10px] text-ink-secondary">
              ⌘K
            </kbd>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-md border border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--ev-confirmed-ink)]">
              Local PII Guard
            </span>
          </div>
        </div>

        {/* SaaS App Body: Compact Sidebar + Real Interactive Engine */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <aside
            aria-label="Workspace navigation preview"
            className="hidden border-r border-hairline bg-subtle/30 p-3 lg:col-span-2 lg:block"
          >
            <div className="space-y-1">
              {SIDEBAR_ITEMS.map(({ label, Icon, active, badge }) => (
                <div
                  key={label}
                  className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                    active
                      ? "bg-surface text-ink shadow-2xs border border-hairline"
                      : "text-ink-secondary"
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                    <span className="truncate">{label}</span>
                  </span>
                  {badge && (
                    <span className="rounded bg-subtle px-1 py-0.2 font-mono text-[9px] text-ink-muted">
                      {badge}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </aside>

          <div className="lg:col-span-10">
            <LandingPreview embedded />
          </div>
        </div>
      </div>
    </motion.div>
  );
}
