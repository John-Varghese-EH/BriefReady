"use client";

import { ArrowUpRight, Lock, Shield, ShieldAlert, Type } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { extractDesignTokens } from "@/domain/design-tokens";
import { maskPii } from "@/domain/pii";
import { SAMPLE_BRIEFS } from "@/domain/samples";
import { buildOfflineDeterministicBrief } from "@/domain/verifier";
import { EvidenceBadge } from "./EvidenceBadge";
import { GlassSegmented, GlassSwitch } from "./liquikit/glass";
import { Meter } from "./liquikit/meter";

interface PreviewSpan {
  id: string;
  start: number;
  end: number;
  kind: "confirmed" | "unclear" | "pii" | "color" | "font" | "budget";
  colorHex?: string;
  tooltip: string;
}

const CURRENCY_RE =
  /(?:(?:₹|\$|€|£|rs\.?|inr|usd|eur|gbp)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|lakh|lakhs|cr|crore))?|\b\d[\d,]*(?:\.\d+)?\s?(?:k|lakh|lakhs|cr|crore)?\s*(?:rupees|rupee|rs\.?|inr|dollars|dollar|usd|euros|euro|eur|pounds|pound|gbp|\/-))/gi;

const MASK_TOKEN_RE = /\[(?:EMAIL|PHONE|URL|ADDRESS)_\d+\]/g;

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

  const highlightSpans = useMemo<PreviewSpan[]>(() => {
    const text = compiled.sourceText;
    const baseCandidates: PreviewSpan[] = [];

    for (const item of compiled.items) {
      if (
        item.quoteSpan &&
        item.quoteSpan.end > item.quoteSpan.start &&
        item.quoteSpan.end <= text.length &&
        (item.status === "confirmed" || item.status === "unclear")
      ) {
        baseCandidates.push({
          id: `item-${item.id}`,
          start: item.quoteSpan.start,
          end: item.quoteSpan.end,
          kind: item.status === "confirmed" ? "confirmed" : "unclear",
          tooltip:
            item.status === "confirmed"
              ? `Confirmed receipt (${item.label})`
              : item.riskNote || `Unclear scope (${item.label})`,
        });
      }
    }

    for (const c of compiled.contradictions) {
      if (c.spanA.end > c.spanA.start && c.spanA.end <= text.length) {
        baseCandidates.push({
          id: `contra-${c.id}-a`,
          start: c.spanA.start,
          end: c.spanA.end,
          kind: "unclear",
          tooltip: `Conflict: ${c.title}`,
        });
      }
      if (c.spanB.end > c.spanB.start && c.spanB.end <= text.length) {
        baseCandidates.push({
          id: `contra-${c.id}-b`,
          start: c.spanB.start,
          end: c.spanB.end,
          kind: "unclear",
          tooltip: `Conflict: ${c.title}`,
        });
      }
    }

    for (const lex of compiled.lexicalMatches) {
      if (lex.end > lex.start && lex.end <= text.length) {
        baseCandidates.push({
          id: lex.id,
          start: lex.start,
          end: lex.end,
          kind: "unclear",
          tooltip: lex.riskReason,
        });
      }
    }

    baseCandidates.sort((a, b) => {
      if (a.start !== b.start) return a.start - b.start;
      return b.end - b.start - (a.end - a.start);
    });

    const baseNonOverlapping: PreviewSpan[] = [];
    let cursor = 0;
    for (const span of baseCandidates) {
      if (span.start >= cursor && span.end > span.start) {
        baseNonOverlapping.push(span);
        cursor = span.end;
      }
    }

    const priorityCandidates: PreviewSpan[] = [];

    if (piiPreviewEnabled) {
      for (const m of text.matchAll(MASK_TOKEN_RE)) {
        if (m.index !== undefined) {
          priorityCandidates.push({
            id: `pii-${m.index}-${m.index + m[0].length}`,
            start: m.index,
            end: m.index + m[0].length,
            kind: "pii",
            tooltip: `Protected locally as ${m[0]}`,
          });
        }
      }
    }

    const tokens = extractDesignTokens(text);
    for (const c of tokens.colors) {
      priorityCandidates.push({
        id: `color-${c.start}-${c.end}`,
        start: c.start,
        end: c.end,
        kind: "color",
        colorHex: c.previewCss,
        tooltip: `Design color token: ${c.raw}`,
      });
    }
    for (const f of tokens.fonts) {
      priorityCandidates.push({
        id: `font-${f.start}-${f.end}`,
        start: f.start,
        end: f.end,
        kind: "font",
        tooltip: `Typography font: ${f.name}`,
      });
    }
    for (const m of text.matchAll(CURRENCY_RE)) {
      if (m.index !== undefined) {
        priorityCandidates.push({
          id: `cur-${m.index}-${m.index + m[0].length}`,
          start: m.index,
          end: m.index + m[0].length,
          kind: "budget",
          tooltip: `Currency / rate figure: ${m[0].trim()}`,
        });
      }
    }

    const rank = (k: PreviewSpan["kind"]) =>
      k === "pii" ? 0 : k === "color" ? 1 : k === "font" ? 2 : 3;

    priorityCandidates.sort((a, b) => {
      if (a.start !== b.start) return a.start - b.start;
      return rank(a.kind) - rank(b.kind);
    });

    const prioritySpans: PreviewSpan[] = [];
    let pCursor = 0;
    for (const p of priorityCandidates) {
      if (p.start >= pCursor && p.end > p.start) {
        prioritySpans.push(p);
        pCursor = p.end;
      }
    }

    if (prioritySpans.length === 0) return baseNonOverlapping;

    const result: PreviewSpan[] = [];
    for (const span of baseNonOverlapping) {
      const overlapping = prioritySpans.filter(
        (p) => p.start < span.end && p.end > span.start
      );
      if (overlapping.length === 0) {
        result.push(span);
        continue;
      }
      let segStart = span.start;
      for (const p of overlapping) {
        if (p.start > segStart) {
          result.push({
            ...span,
            id: `${span.id}-p${segStart}`,
            start: segStart,
            end: Math.min(p.start, span.end),
          });
        }
        segStart = Math.max(segStart, p.end);
      }
      if (segStart < span.end) {
        result.push({
          ...span,
          id: `${span.id}-t${segStart}`,
          start: segStart,
          end: span.end,
        });
      }
    }

    result.push(...prioritySpans);
    result.sort((a, b) => a.start - b.start);
    return result;
  }, [compiled, piiPreviewEnabled]);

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
                s.id === "aurora-weddings"
                  ? "Aurora"
                  : s.id === "bakery"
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
            <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-ink">
              {(() => {
                const text = compiled.sourceText;
                const nodes: React.ReactNode[] = [];
                let cursor = 0;

                for (const span of highlightSpans) {
                  if (span.start > cursor) {
                    nodes.push(
                      <span key={`p-${cursor}`}>
                        {text.slice(cursor, span.start)}
                      </span>
                    );
                  }
                  const isFocused =
                    focusedQuoteSpan &&
                    span.start < focusedQuoteSpan.end &&
                    span.end > focusedQuoteSpan.start;
                  const focusClass = isFocused
                    ? "animate-quote-pulse ring-2 ring-ink"
                    : "";

                  if (span.kind === "pii") {
                    nodes.push(
                      <span
                        key={span.id}
                        title={span.tooltip}
                        className={`mx-0.5 inline-flex items-center gap-1 rounded-sm border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-1 py-0.5 align-baseline font-mono text-[11px] leading-none text-[#1D4ED8] dark:border-[#60A5FA]/35 dark:bg-[#3B82F6]/20 dark:text-[#93C5FD] ${focusClass}`}
                      >
                        <Lock className="h-2.5 w-2.5 shrink-0" strokeWidth={1.75} />
                        {text.slice(span.start, span.end)}
                      </span>
                    );
                  } else if (span.kind === "color" && span.colorHex) {
                    nodes.push(
                      <span
                        key={span.id}
                        title={span.tooltip}
                        className={`mx-0.5 inline-flex items-center gap-1 rounded-sm border border-strong bg-subtle px-1 py-0.5 align-baseline font-mono text-[11px] leading-none text-ink ${focusClass}`}
                      >
                        <span
                          aria-hidden="true"
                          className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px] border border-black/15 dark:border-white/25"
                          style={{ backgroundColor: span.colorHex }}
                        />
                        {text.slice(span.start, span.end)}
                      </span>
                    );
                  } else if (span.kind === "font") {
                    nodes.push(
                      <span
                        key={span.id}
                        title={span.tooltip}
                        className={`mx-0.5 inline-flex items-center gap-1 rounded-sm border border-strong bg-subtle px-1 py-0.5 align-baseline font-mono text-[11px] leading-none text-ink ${focusClass}`}
                      >
                        <Type className="h-2.5 w-2.5 shrink-0 text-ink-secondary" strokeWidth={1.75} />
                        {text.slice(span.start, span.end)}
                      </span>
                    );
                  } else if (span.kind === "budget" || span.kind === "confirmed") {
                    nodes.push(
                      <span
                        key={span.id}
                        title={span.tooltip}
                        className={`rounded-xs border-b-2 border-[#10B981] bg-[var(--ev-confirmed-bg)] px-0.5 text-[var(--ev-confirmed-ink)] ${focusClass}`}
                      >
                        {text.slice(span.start, span.end)}
                      </span>
                    );
                  } else {
                    nodes.push(
                      <span
                        key={span.id}
                        title={span.tooltip}
                        className={`rounded-xs border-b-2 border-[#F59E0B] bg-[var(--ev-unclear-bg)] px-0.5 text-[var(--ev-unclear-ink)] ${focusClass}`}
                      >
                        {text.slice(span.start, span.end)}
                      </span>
                    );
                  }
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
