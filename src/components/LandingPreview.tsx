"use client";

import { ArrowUpRight, Lock, Shield, ShieldAlert, Type } from "lucide-react";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { extractDesignTokens } from "@/domain/design-tokens";
import { maskPii } from "@/domain/pii";
import { SAMPLE_BRIEFS } from "@/domain/samples";
import { buildOfflineDeterministicBrief } from "@/domain/verifier";
import { EvidenceBadge } from "./EvidenceBadge";
import { GlassSegmented, GlassSwitch } from "./liquikit/glass";
import { Meter } from "./liquikit/meter";
import { WorkspaceLink } from "./WorkspaceTransition";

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
  const [mobileMessageExpanded, setMobileMessageExpanded] = useState(false);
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
  const topContradiction = compiled.contradictions[0] ?? null;
  const topAuditItem = useMemo(
    () =>
      compiled.items.find(
        (item) => item.status === "unclear" || item.status === "missing"
      ) ?? previewItems[0] ?? null,
    [compiled.items, previewItems]
  );

  const selectScenario = (val: string) => {
    setSelectedId(val);
    setFocusedQuoteSpan(null);
    setMobileMessageExpanded(false);
  };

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

  const renderHighlightedSource = () => {
    const text = compiled.sourceText;
    const nodes: React.ReactNode[] = [];
    let cursor = 0;

    for (const span of highlightSpans) {
      if (span.start > cursor) {
        nodes.push(
          <span key={`p-${cursor}`}>{text.slice(cursor, span.start)}</span>
        );
      }
      const isFocused =
        focusedQuoteSpan &&
        span.start < focusedQuoteSpan.end &&
        span.end > focusedQuoteSpan.start;
      const focusClass = isFocused ? "animate-quote-pulse ring-2 ring-ink" : "";

      if (span.kind === "pii") {
        nodes.push(
          <span
            key={span.id}
            title={span.tooltip}
            className={`mx-[1px] inline-flex items-center gap-1 rounded-md border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-1.5 py-[2px] align-baseline font-mono text-[12px] leading-[1.25] text-[#1D4ED8] [box-decoration-break:clone] dark:border-[#60A5FA]/35 dark:bg-[#3B82F6]/20 dark:text-[#93C5FD] ${focusClass}`}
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
            className={`mx-[1px] inline-flex items-center gap-1 rounded-md border border-strong bg-subtle px-1.5 py-[2px] align-baseline font-mono text-[12px] leading-[1.25] text-ink [box-decoration-break:clone] ${focusClass}`}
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
            className={`mx-[1px] inline-flex items-center gap-1 rounded-md border border-strong bg-subtle px-1.5 py-[2px] align-baseline font-mono text-[12px] leading-[1.25] text-ink [box-decoration-break:clone] ${focusClass}`}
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
            className={`mx-[1px] inline rounded-md bg-[var(--ev-confirmed-bg)] px-1.5 py-[1.5px] align-baseline text-[13px] leading-[1.25] text-[var(--ev-confirmed-ink)] ring-1 ring-inset ring-[var(--ev-confirmed-border)] [box-decoration-break:clone] ${focusClass}`}
          >
            {text.slice(span.start, span.end)}
          </span>
        );
      } else {
        nodes.push(
          <span
            key={span.id}
            title={span.tooltip}
            className={`mx-[1px] inline rounded-md bg-[var(--ev-unclear-bg)] px-1.5 py-[1.5px] align-baseline text-[13px] leading-[1.25] text-[var(--ev-unclear-ink)] ring-1 ring-inset ring-[var(--ev-unclear-border)] [box-decoration-break:clone] ${focusClass}`}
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
  };

  const content = (
    <>
      {/* Mobile-only compact preview (< md) */}
      <div className="md:hidden">
        <div className="space-y-2 border-b border-hairline bg-subtle/75 px-3 py-2.5">
          {/* Row 1: Horizontally scrollable scenario strip */}
          <div
            role="tablist"
            aria-label="Select sample client brief"
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto whitespace-nowrap"
          >
            {SAMPLE_BRIEFS.map((s) => {
              const isSelected = s.id === selectedId;
              const shortLabel =
                s.id === "aurora-weddings"
                  ? "Aurora"
                  : s.id === "bakery"
                  ? "Bakery Site"
                  : s.id === "campus-app"
                  ? "Campus App"
                  : "Marketplace";
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => selectScenario(s.id)}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                    isSelected
                      ? "bg-accent text-accent-ink shadow-2xs"
                      : "border border-hairline bg-surface text-ink-secondary hover:text-ink"
                  }`}
                >
                  {shortLabel}
                </button>
              );
            })}
          </div>

          {/* Row 2: Single-line status strip */}
          <div className="flex items-center justify-between gap-1.5 pt-0.5">
            <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] text-ink-secondary">
              <Shield className="h-3 w-3 shrink-0" strokeWidth={1.5} />
              <span>PII</span>
              <GlassSwitch
                aria-label="Toggle PII masking in mobile preview"
                checked={piiPreviewEnabled}
                onCheckedChange={setPiiPreviewEnabled}
                width={50}
                height={24}
              />
            </div>
            <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-[11px] tabular-nums">
              <span className="font-semibold text-ink">
                {compiled.readinessScore}% Ready
              </span>
              {compiled.contradictions.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md border border-[var(--ev-missing-border)] bg-[var(--ev-missing-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ev-missing-ink)]">
                  <ShieldAlert className="h-2.5 w-2.5 shrink-0" strokeWidth={1.5} />
                  <span>
                    {compiled.contradictions.length}{" "}
                    {compiled.contradictions.length === 1
                      ? "Conflict"
                      : "Conflicts"}
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Clamped Raw Chat + Pinned Audit Callout */}
        <div className="space-y-3 p-3.5">
          <div>
            <div className="flex items-center justify-between gap-2">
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
            <div
              className={`relative mt-2 ${
                mobileMessageExpanded ? "" : "max-h-[170px] overflow-hidden"
              }`}
            >
              <p className="whitespace-pre-wrap text-[13px] leading-[2.1] text-ink">
                {renderHighlightedSource()}
              </p>
              {!mobileMessageExpanded && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[var(--bg-surface)] via-[var(--bg-surface)]/80 to-transparent"
                />
              )}
            </div>

            <button
              type="button"
              onClick={() => setMobileMessageExpanded((prev) => !prev)}
              className="mt-1.5 text-[11px] font-semibold text-ink-secondary underline decoration-hairline underline-offset-4 hover:text-ink"
            >
              {mobileMessageExpanded ? "Show less" : "Show full message"}
            </button>
          </div>

          {/* Pinned Audit Callout */}
          {topContradiction ? (
            <div className="rounded-xl border border-[var(--ev-missing-border)] bg-[var(--ev-missing-bg)] p-3 text-xs text-[var(--ev-missing-ink)]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
                  <span>{topContradiction.title}</span>
                </span>
                <span className="shrink-0 rounded border border-[var(--ev-missing-border)] bg-surface/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                  Contradiction
                </span>
              </div>
              <p className="mt-1 leading-relaxed opacity-90">
                {topContradiction.description}
              </p>
              <div className="mt-1.5 font-mono text-[11px]">
                &ldquo;{topContradiction.quoteA}&rdquo; vs &ldquo;
                {topContradiction.quoteB}&rdquo;
              </div>
            </div>
          ) : topAuditItem ? (
            <div className="rounded-xl border border-hairline bg-subtle/40 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-ink">
                    {topAuditItem.label}
                  </div>
                  <p
                    className={`mt-1 text-xs leading-relaxed ${
                      topAuditItem.status === "missing"
                        ? "font-mono text-[var(--ev-missing-ink)]"
                        : "text-ink"
                    }`}
                  >
                    {topAuditItem.claim}
                  </p>
                  {topAuditItem.verbatimQuote && topAuditItem.quoteSpan && (
                    <button
                      type="button"
                      onClick={() => setFocusedQuoteSpan(topAuditItem.quoteSpan)}
                      className="tactile-btn mt-1.5 inline-flex items-center rounded-md border border-hairline bg-surface px-2 py-0.5 font-mono text-[10px] tabular-nums text-ink-secondary hover:border-strong hover:text-ink"
                    >
                      Receipt [{topAuditItem.quoteSpan.start}:
                      {topAuditItem.quoteSpan.end}]: &ldquo;
                      {topAuditItem.verbatimQuote}&rdquo;
                    </button>
                  )}
                </div>
                <EvidenceBadge status={topAuditItem.status} />
              </div>
            </div>
          ) : null}

          <div className="border-t border-hairline">
            <WorkspaceLink
              href={`/workspace?sample=${sample.id}`}
              className="group tactile-btn inline-flex w-full items-center justify-between py-2.5 text-xs font-semibold text-ink hover:text-ink-secondary focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span>Inspect full X-Ray audit in Workspace</span>
              <ArrowUpRight
                className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                strokeWidth={1.5}
              />
            </WorkspaceLink>
          </div>
        </div>
      </div>

      {/* Desktop layout (md: and above) */}
      <div className="hidden md:block">
        <div className="flex flex-nowrap items-center justify-between gap-2.5 border-b border-hairline bg-subtle/75 px-4 py-2.5">
          <div className="no-scrollbar min-w-0 shrink overflow-x-auto overflow-y-hidden py-1">
            <GlassSegmented
              aria-label="Select sample client brief"
              value={selectedId}
              onValueChange={selectScenario}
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

          <div className="flex shrink-0 flex-nowrap items-center gap-3">
            <div className="flex items-center gap-1.5 whitespace-nowrap text-xs text-ink-secondary">
              <Shield className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              <span>PII Mask</span>
              <GlassSwitch
                aria-label="Toggle PII masking in preview"
                checked={piiPreviewEnabled}
                onCheckedChange={setPiiPreviewEnabled}
                width={50}
                height={24}
              />
            </div>

            <div className="flex items-center gap-2 whitespace-nowrap font-mono text-xs tabular-nums text-ink">
              <div className="w-16 lg:w-20">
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
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[var(--ev-missing-border)] bg-[var(--ev-missing-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ev-missing-ink)]">
                  <ShieldAlert className="h-3 w-3 shrink-0" strokeWidth={1.5} />
                  {compiled.contradictions.length}{" "}
                  {compiled.contradictions.length === 1 ? "Conflict" : "Conflicts"}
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
              <p className="mt-4 whitespace-pre-wrap text-sm leading-[2.1] text-ink">
                {renderHighlightedSource()}
              </p>
            </div>

            <div className="mt-6 border-t border-hairline pt-4">
              <WorkspaceLink
                href={`/workspace?sample=${sample.id}`}
                className="group tactile-btn inline-flex items-center gap-2 text-xs font-semibold text-ink hover:text-ink-secondary focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span>Inspect full X-Ray audit in Workspace</span>
                <ArrowUpRight
                  className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  strokeWidth={1.5}
                />
              </WorkspaceLink>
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
