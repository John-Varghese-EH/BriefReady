"use client";

import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { GlassSwitch } from "@/components/liquikit/glass";
import { WorkspaceLink } from "@/components/WorkspaceTransition";

interface PillarDatum {
  id: string;
  short: string;
  label: string;
  score: number;
  status: "confirmed" | "unclear" | "missing";
  offset: string;
  quote: string;
}

const PILLARS: PillarDatum[] = [
  {
    id: "deliv",
    short: "Deliv",
    label: "Deliverables",
    score: 92,
    status: "confirmed",
    offset: "[42:64]",
    quote: '"artisan bakery website"',
  },
  {
    id: "feat",
    short: "Feat",
    label: "Capabilities",
    score: 78,
    status: "unclear",
    offset: "[70:85]",
    quote: '"online ordering"',
  },
  {
    id: "asset",
    short: "Asset",
    label: "Content Ownership",
    score: 46,
    status: "unclear",
    offset: "[146:177]",
    quote: '"You handle the text and photos"',
  },
  {
    id: "date",
    short: "Date",
    label: "Target Deadline",
    score: 84,
    status: "unclear",
    offset: "[89:99]",
    quote: '"next month"',
  },
  {
    id: "cost",
    short: "Cost",
    label: "Budget Ceiling",
    score: 96,
    status: "confirmed",
    offset: "[195:209]",
    quote: '"around ₹45,000"',
  },
  {
    id: "dod",
    short: "DoD",
    label: "Definition of Done",
    score: 32,
    status: "missing",
    offset: "Unverified",
    quote: "Locked as To be confirmed",
  },
];

const PROVIDERS = [
  {
    id: "gemini",
    name: "Gemini Helium",
    tag: "Default Free Tier",
    schema: "Zod v4 JSON Schema",
    boundary: "Server Env / BYOK",
    fallback: "Auto-degrades to Stage 1 on 429",
  },
  {
    id: "groq",
    name: "Groq LPU",
    tag: "BYOK · Strict",
    schema: "strict: true Constrained",
    boundary: "Ephemeral x-byok-key",
    fallback: "Zero server key logging",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    tag: "BYOK · ZDR",
    schema: "response_format json_schema",
    boundary: "Zero-Data-Retention Notice",
    fallback: "Zod .parse() double-check",
  },
  {
    id: "offline",
    name: "Stage 1 Deterministic",
    tag: "Offline Engine",
    schema: "Pure TS Lexical Scanner",
    boundary: "100% In-Browser",
    fallback: "Zero network dependency",
  },
] as const;

export function FeatureShowcaseCards() {
  const [selectedPillarId, setSelectedPillarId] = useState<string>("cost");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [piiProtected, setPiiProtected] = useState(true);
  const [activeProviderId, setActiveProviderId] =
    useState<(typeof PROVIDERS)[number]["id"]>("gemini");

  const activePillar =
    PILLARS.find((p) => p.id === selectedPillarId) ?? PILLARS[0];
  const activeProvider =
    PROVIDERS.find((p) => p.id === activeProviderId) ?? PROVIDERS[0];

  const visibleScore = verifiedOnly ? 94 : 71;

  return (
    <section
      aria-label="Core Verification Guarantees"
      className="mt-12 grid grid-cols-1 gap-4 sm:mt-16 sm:gap-5 md:grid-cols-12"
    >
      {/* Tile 1 (7 cols): Verbatim Quote Grounding & 6-Pillar Instrument */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-40px" }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-[26px] border border-hairline/90 bg-surface/92 p-5 squircle-card shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_20px_60px_-16px_rgba(0,0,0,0.08)] [[data-theme=dark]_&]:bg-surface/90 [[data-theme=dark]_&]:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_24px_70px_-16px_rgba(0,0,0,0.6)] md:col-span-7 sm:p-7"
      >
        <div className="flex flex-col gap-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
              Stage 3 Verification
            </p>
            <h2 className="mt-1.5 font-display text-2xl tracking-tight text-ink sm:text-[1.75rem]">
              Every requirement anchored to a receipt
            </h2>
          </div>

          <div className="grid w-full grid-cols-2 items-center gap-1 rounded-full border border-hairline bg-subtle/85 p-1 sm:inline-flex sm:w-auto">
            <button
              type="button"
              onClick={() => setVerifiedOnly(false)}
              className={`min-h-[32px] whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-medium transition ${
                !verifiedOnly
                  ? "bg-accent text-accent-ink shadow-xs"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              All 6 Pillars
            </button>
            <button
              type="button"
              onClick={() => setVerifiedOnly(true)}
              className={`min-h-[32px] whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-medium transition ${
                verifiedOnly
                  ? "bg-accent text-accent-ink shadow-xs"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              Verified Only
            </button>
          </div>
        </div>

        {/* Interactive Bar Instrument */}
        <div className="mt-5 rounded-2xl border border-hairline/90 bg-canvas/75 p-3.5 squircle-sm sm:mt-6 sm:p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="font-mono text-[11px] text-ink-secondary">
              Readiness Telemetry
            </span>
            <motion.span
              key={visibleScore}
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="font-mono text-sm font-semibold text-ink tabular-nums"
            >
              {visibleScore}%
            </motion.span>
          </div>

          <div className="relative grid grid-cols-6 gap-1.5 pt-2 sm:gap-2.5">
            {/* Subtle horizontal reference grid */}
            <div className="pointer-events-none absolute inset-x-0 top-6 bottom-6 flex flex-col justify-between">
              <div className="border-t border-dashed border-hairline/60" />
              <div className="border-t border-dashed border-hairline/60" />
            </div>

            {PILLARS.map((bar, idx) => {
              const isSelected = bar.id === activePillar.id;
              const isDimmed = verifiedOnly && bar.status !== "confirmed";
              const barColor =
                bar.status === "confirmed"
                  ? "bg-[#10B981]"
                  : bar.status === "unclear"
                    ? "bg-[#F59E0B]"
                    : "bg-[#EF4444]/85";

              return (
                <button
                  key={bar.id}
                  type="button"
                  onClick={() => setSelectedPillarId(bar.id)}
                  onMouseEnter={() => setSelectedPillarId(bar.id)}
                  className="group relative flex flex-col items-center gap-2 focus:outline-none"
                >
                  <div className="flex h-24 w-full items-end justify-center rounded-xl bg-subtle/40 px-1.5 py-1.5 transition group-hover:bg-subtle/80">
                    <motion.div
                      initial={{ scaleY: 0.35 }}
                      animate={{
                        scaleY: isDimmed ? 0.22 : 1,
                        opacity: isDimmed ? 0.25 : isSelected ? 1 : 0.78,
                      }}
                      transition={{
                        type: "spring",
                        stiffness: 340,
                        damping: 26,
                        delay: idx * 0.03,
                      }}
                      style={{
                        height: `${bar.score}%`,
                        transformOrigin: "bottom",
                      }}
                      className={`w-full max-w-[22px] rounded-md transition-shadow ${barColor} ${
                        isSelected
                          ? "ring-2 ring-ink/25 ring-offset-2 ring-offset-canvas"
                          : ""
                      }`}
                    />
                  </div>
                  <span
                    className={`font-mono text-[10px] transition-colors ${
                      isSelected
                        ? "font-semibold text-ink"
                        : "text-ink-muted group-hover:text-ink-secondary"
                    }`}
                  >
                    {bar.short}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Live Receipt Inspector Strip */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-surface/85 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs">
              {activePillar.status === "confirmed" ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
              ) : activePillar.status === "unclear" ? (
                <AlertTriangle className="h-3.5 w-3.5 text-[#F59E0B]" />
              ) : (
                <Lock className="h-3.5 w-3.5 text-[#EF4444]" />
              )}
              <span className="font-medium text-ink">{activePillar.label}</span>
              <span className="font-mono text-[11px] text-ink-muted">
                {activePillar.offset}
              </span>
            </div>
            <AnimatePresence mode="wait">
              <motion.span
                key={activePillar.id}
                initial={{ opacity: 0, x: 4 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -4 }}
                transition={{ duration: 0.16 }}
                className="font-mono text-[11px] text-ink-secondary"
              >
                {activePillar.quote}
              </motion.span>
            </AnimatePresence>
          </div>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-ink-secondary">
          Every extracted claim is checked verbatim against the raw client text. Unverified assertions auto-downgrade to{" "}
          <code className="font-mono text-ink">To be confirmed</code>.
        </p>
      </motion.div>

      {/* Tile 2 (5 cols): Reversible Local PII Scrubber */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-40px" }}
        transition={{ duration: 0.45, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex flex-col justify-between overflow-hidden rounded-[26px] border border-hairline/90 bg-surface/92 p-5 squircle-card shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_20px_60px_-16px_rgba(0,0,0,0.08)] [[data-theme=dark]_&]:bg-surface/90 [[data-theme=dark]_&]:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_24px_70px_-16px_rgba(0,0,0,0.6)] md:col-span-5 sm:p-7"
      >
        <div>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                Client-Side Guard
              </p>
              <h2 className="mt-1.5 font-display text-2xl tracking-tight text-ink sm:text-[1.75rem]">
                Zero raw PII leaves
              </h2>
            </div>

            <div className="pt-1">
              <GlassSwitch
                checked={piiProtected}
                onCheckedChange={setPiiProtected}
                width={54}
                height={24}
                aria-label="Toggle local PII scrubbing preview"
              />
            </div>
          </div>

          {/* Interactive Message Redaction Canvas */}
          <div className="mt-6 rounded-2xl border border-hairline/90 bg-canvas/75 p-4 squircle-sm">
            <div className="flex items-center justify-between border-b border-hairline/70 pb-2.5">
              <div className="flex items-center gap-1.5">
                <ShieldCheck
                  className={`h-3.5 w-3.5 transition-colors ${
                    piiProtected ? "text-[#10B981]" : "text-[#F59E0B]"
                  }`}
                  strokeWidth={1.75}
                />
                <span className="font-mono text-[10px] font-medium text-ink-secondary">
                  {piiProtected ? "Masked Payload" : "Local Browser View"}
                </span>
              </div>
              <span className="font-mono text-[10px] text-ink-muted">
                Offsets intact
              </span>
            </div>

            <div className="mt-3 space-y-2.5 font-mono text-[11px] leading-relaxed text-ink-secondary">
              <p>
                &ldquo;Send quote to{" "}
                <motion.span
                  key={piiProtected ? "e-mask" : "e-raw"}
                  initial={{ opacity: 0.4, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className={`inline-block rounded px-1.5 py-0.5 font-medium ${
                    piiProtected
                      ? "border border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] text-[var(--ev-confirmed-ink)]"
                      : "border border-hairline bg-surface text-ink"
                  }`}
                >
                  {piiProtected ? "[EMAIL_1]" : "hello@crumb.in"}
                </motion.span>{" "}
                or call{" "}
                <motion.span
                  key={piiProtected ? "p-mask" : "p-raw"}
                  initial={{ opacity: 0.4, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className={`inline-block rounded px-1.5 py-0.5 font-medium ${
                    piiProtected
                      ? "border border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] text-[var(--ev-confirmed-ink)]"
                      : "border border-hairline bg-surface text-ink"
                  }`}
                >
                  {piiProtected ? "[PHONE_1]" : "+91 98450 12345"}
                </motion.span>
                .&rdquo;
              </p>

              <div className="flex items-center justify-between rounded-xl border border-hairline bg-surface/80 px-3 py-2 text-[10px]">
                <span className="text-ink-muted">Reference Link</span>
                <span
                  className={
                    piiProtected ? "text-[#10B981] font-medium" : "text-ink"
                  }
                >
                  {piiProtected ? "[URL_1]" : "crumb.in/menu"}
                </span>
              </div>
            </div>
          </div>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-ink-secondary">
          Emails, phone numbers, and URLs are tokenized in your browser before analysis and restored locally with exact highlight offsets preserved.
        </p>
      </motion.div>

      {/* Tile 3 (12 cols): Multi-Provider Execution Router & Offline Fallback */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-40px" }}
        transition={{ duration: 0.45, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-[26px] border border-hairline/90 bg-surface/92 p-5 squircle-card shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_20px_60px_-16px_rgba(0,0,0,0.08)] [[data-theme=dark]_&]:bg-surface/90 [[data-theme=dark]_&]:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_24px_70px_-16px_rgba(0,0,0,0.6)] md:col-span-12 sm:p-7"
      >
        <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-5">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
              <Cpu className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Execution Router</span>
            </div>
            <h2 className="mt-1.5 font-display text-2xl tracking-tight text-ink sm:text-[1.75rem]">
              Zero lock-in, zero dead screens
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
              Start on the built-in free tier, plug in your own Gemini, Groq, or OpenRouter key in-browser, or run the deterministic scanner offline anytime.
            </p>
            <WorkspaceLink
              href="/workspace"
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-ink transition hover:opacity-75"
            >
              <span>Configure provider in Workspace</span>
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </WorkspaceLink>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <div className="rounded-2xl border border-hairline/90 bg-canvas/75 p-3 squircle-sm">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PROVIDERS.map((p) => {
                  const active = p.id === activeProvider.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setActiveProviderId(p.id)}
                      className={`relative rounded-xl px-3 py-2.5 text-left transition ${
                        active
                          ? "text-accent-ink"
                          : "text-ink-secondary hover:bg-subtle/70 hover:text-ink"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="active-provider-pill"
                          transition={{
                            type: "spring",
                            stiffness: 380,
                            damping: 30,
                          }}
                          className="absolute inset-0 rounded-xl bg-accent shadow-xs"
                        />
                      )}
                      <span className="relative z-10 block text-[11px] font-semibold">
                        {p.name}
                      </span>
                      <span
                        className={`relative z-10 mt-0.5 block font-mono text-[9px] ${
                          active ? "text-accent-ink/75" : "text-ink-muted"
                        }`}
                      >
                        {p.tag}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 border-t border-hairline/70 pt-3 sm:grid-cols-3">
                <div className="rounded-xl border border-hairline bg-surface/85 px-3 py-2">
                  <span className="block font-mono text-[9px] uppercase tracking-wider text-ink-muted">
                    Schema Validation
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-ink">
                    <Sparkles className="h-3 w-3 text-[#10B981]" />
                    {activeProvider.schema}
                  </span>
                </div>
                <div className="rounded-xl border border-hairline bg-surface/85 px-3 py-2">
                  <span className="block font-mono text-[9px] uppercase tracking-wider text-ink-muted">
                    Key Boundary
                  </span>
                  <span className="mt-0.5 block font-mono text-[11px] text-ink">
                    {activeProvider.boundary}
                  </span>
                </div>
                <div className="rounded-xl border border-hairline bg-surface/85 px-3 py-2">
                  <span className="block font-mono text-[9px] uppercase tracking-wider text-ink-muted">
                    Resilience
                  </span>
                  <span className="mt-0.5 block font-mono text-[11px] text-ink">
                    {activeProvider.fallback}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
