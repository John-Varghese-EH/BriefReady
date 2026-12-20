"use client";

import { ArrowUpRight, Shield, ShieldAlert } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { maskPii } from "@/domain/pii";
import { SAMPLE_BRIEFS } from "@/domain/samples";
import { buildOfflineDeterministicBrief } from "@/domain/verifier";
import { EvidenceBadge } from "./EvidenceBadge";
import { GlassSegmented, GlassSwitch } from "./liquikit/glass";
import { Meter } from "./liquikit/meter";

export function LandingPreview({ embedded = false }: { embedded?: boolean }) {
  const [selectedId, setSelectedId] = useState(SAMPLE_BRIEFS[0].id);
  const [piiPreviewEnabled, setPiiPreviewEnabled] = useState(true);
  const [focusedQuoteSpan, setFocusedQuoteSpan] = useState<{
    start: number;
    end: number;
  } | null>(null);

  const sample = useMemo(
    () => SAMPLE_BRIEFS.find((s) => s.id === selectedId) ?? SAMPLE_BRIEFS[0],
    [selectedId]
  );

  const piiResult = useMemo(
    () => (piiPreviewEnabled ? maskPii(sample.text) : null),
    [piiPreviewEnabled, sample.text]
  );

  const displaySource = piiResult ? piiResult.maskedText : sample.text;

  const compiled = useMemo(
    () => buildOfflineDeterministicBrief(displaySource),
    [displaySource]
  );

  const previewItems = useMemo(() => compiled.items.slice(0, 4), [compiled]);

  const content = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-hairline bg-subtle/75 px-3 py-2.5 sm:gap-3 sm:px-5 sm:py-3">
        <div className="no-scrollbar max-w-full overflow-x-auto overflow-y-hidden px-0.5 py-1">
          <GlassSegmented
            aria-label="Select sample client brief"
            value={selectedId}
            onValueChange={(val) => {
              setSelectedId(val);
              setFocusedQuoteSpan(null);
            }}
            height={32}
            options={SAMPLE_BRIEFS.map((s) => ({
              value: s.id,
              label:
                s.id === "bakery"
                  ? "Bakery Site"
                  : s.id === "campus-app"
                  ? "Campus App"
                  : "Marketplace",
            }))}
          />
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2 text-xs text-ink-secondary">
            <Shield className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>PII Masking</span>
            <GlassSwitch
              aria-label="Toggle PII masking in preview"
              checked={piiPreviewEnabled}
              onCheckedChange={setPiiPreviewEnabled}
              width={56}
              height={24}
            />
          </div>

          <div className="flex items-center gap-2.5 font-mono text-xs tabular-nums text-ink">
            <div className="w-24">
              <Meter
                aria-label="Preview readiness score"
                value={compiled.readinessScore}
                min={0}
                max={100}
                tint="var(--accent-primary)"
              />
            </div>
            <span className="font-semibold">
              {compiled.readinessScore}%
            </span>
            {compiled.contradictions.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md border border-[var(--ev-missing-border)] bg-[var(--ev-missing-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--ev-missing-ink)]">
                <ShieldAlert className="h-3 w-3" strokeWidth={1.5} />
                {compiled.contradictions.length}{" "}
                {compiled.contradictions.length === 1
                  ? "Contradiction"
                  : "Contradictions"}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12">
        <div className="flex min-w-0 flex-col justify-between border-b border-hairline p-4 sm:p-6 md:col-span-5 md:border-b-0 md:border-r">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                Raw Client Message
              </span>
              {piiResult && piiResult.maskedCount > 0 && (
                <span className="text-[11px] font-medium text-[var(--ev-confirmed-ink)]">
                  {piiResult.maskedCount}{" "}
                  {piiResult.maskedCount === 1 ? "detail" : "details"} protected
                </span>
              )}
            </div>
            <p className="mt-4 text-sm leading-7 text-ink">
              {(() => {
                const text = compiled.sourceText;
                const spans = compiled.lexicalMatches.slice(0, 7);
                const nodes: React.ReactNode[] = [];
                let cursor = 0;

                for (const span of spans) {
                  if (span.start > cursor) {
                    nodes.push(
                      <span key={`p-${cursor}`}>
                        {text.slice(cursor, span.start)}
                      </span>
                    );
                  }
                  const isFocused =
                    focusedQuoteSpan &&
                    focusedQuoteSpan.start === span.start &&
                    focusedQuoteSpan.end === span.end;
                  nodes.push(
                    <span
                      key={span.id}
                      className={`rounded-xs border-b-2 border-[#F59E0B] bg-[var(--ev-unclear-bg)] px-0.5 text-[var(--ev-unclear-ink)] ${
                        isFocused ? "animate-quote-pulse ring-2 ring-ink" : ""
                      }`}
                    >
                      {text.slice(span.start, span.end)}
                    </span>
                  );
                  cursor = span.end;
                }
                if (cursor < text.length) {
                  nodes.push(<span key="p-end">{text.slice(cursor)}</span>);
                }
                return nodes;
              })()}
            </p>
          </div>

          <div className="mt-6 border-t border-hairline pt-4">
            <Link
              href={`/workspace?sample=${sample.id}`}
              className="group tactile-btn inline-flex items-center gap-2 text-xs font-semibold text-ink hover:text-ink-secondary focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span>Inspect full X-Ray audit in Workspace</span>
              <ArrowUpRight
                className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                strokeWidth={1.5}
              />
            </Link>
          </div>
        </div>

        <div className="min-w-0 divide-y divide-hairline md:col-span-7">
          {previewItems.map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-3 p-4 transition-colors hover:bg-subtle/40 sm:gap-4 sm:p-5"
            >
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-ink">
                  {item.label}
                </div>
                <p
                  className={`mt-1 text-sm ${
                    item.status === "missing"
                      ? "font-mono text-[var(--ev-missing-ink)]"
                      : "text-ink"
                  }`}
                >
                  {item.claim}
                </p>
                {item.verbatimQuote && item.quoteSpan && (
                  <button
                    type="button"
                    onClick={() => setFocusedQuoteSpan(item.quoteSpan)}
                    className="tactile-btn mt-1.5 inline-flex items-center rounded-md border border-hairline bg-subtle px-2 py-0.5 font-mono text-[11px] tabular-nums text-ink-secondary hover:border-strong hover:text-ink"
                  >
                    Receipt [{item.quoteSpan.start}:{item.quoteSpan.end}]: &ldquo;
                    {item.verbatimQuote}&rdquo;
                  </button>
                )}
              </div>
              <EvidenceBadge status={item.status} />
            </div>
          ))}
        </div>
      </div>
    </>
  );

  if (embedded) {
    return (
      <section aria-label="Interactive Evidence-First Brief Preview">
        {content}
      </section>
    );
  }

  return (
    <motion.section
      id="live-preview"
      aria-label="Interactive Evidence-First Brief Preview"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="mt-14 overflow-hidden rounded-2xl border border-hairline bg-surface squircle-card"
    >
      {content}
    </motion.section>
  );
}
