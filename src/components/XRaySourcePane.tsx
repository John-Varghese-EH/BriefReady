"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import {
  Archive,
  ChevronDown,
  ChevronUp,
  Edit3,
  Eye,
  Lock,
  RotateCw,
  Send,
  Shield,
  Sparkles,
  Type,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { extractDesignTokens } from "@/domain/design-tokens";
import { maskPii } from "@/domain/pii";
import type { ByokSettings } from "@/domain/preferences";
import { SAMPLE_BRIEFS } from "@/domain/samples";
import { CATEGORY_LABELS } from "@/domain/scanner";
import type { CompiledBrief } from "@/domain/verifier";
import { Button } from "./button";
import { Switch } from "./switch";
import { SourceAttachMenu } from "./SourceAttachMenu";

interface HighlightSpan {
  id: string;
  start: number;
  end: number;
  kind:
    | "confirmed"
    | "unclear"
    | "pii"
    | "color"
    | "font"
    | "budget"
    | "budget_unclear";
  tooltip: string;
  piiToken?: string;
  colorHex?: string;
  linkedItemId?: string;
}

interface XRaySourcePaneProps {
  rawText: string;
  onChangeText: (text: string) => void;
  piiEnabled: boolean;
  onTogglePii: (enabled: boolean) => void;
  aiEnabled: boolean;
  onToggleAi: (enabled: boolean) => void;
  aiFallbackReason?: string | null;
  allowedPiiValues?: ReadonlySet<string>;
  onToggleAllowPiiValue?: (value: string) => void;
  compiledBrief: CompiledBrief | null;
  isEditingRaw: boolean;
  onToggleEditRaw: (editing: boolean) => void;
  activeHighlightId: string | null;
  onSelectSpan: (itemId: string | null, spanId: string) => void;
  onAudit: () => void;
  onOpenRerun?: () => void;
  onLoadSample: (text: string) => void;
  onOpenImport: () => void;
  byokSettings?: ByokSettings;
  isAnalyzing: boolean;
}

export function XRaySourcePane({
  rawText,
  onChangeText,
  piiEnabled,
  onTogglePii,
  aiEnabled,
  onToggleAi,
  aiFallbackReason,
  allowedPiiValues,
  onToggleAllowPiiValue,
  compiledBrief,
  isEditingRaw,
  onToggleEditRaw,
  activeHighlightId,
  onSelectSpan,
  onAudit,
  onOpenRerun,
  onLoadSample,
  onOpenImport,
  byokSettings,
  isAnalyzing,
}: XRaySourcePaneProps) {
  const spanRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const rawTextRef = useRef(rawText);
  useEffect(() => {
    rawTextRef.current = rawText;
  }, [rawText]);
  const [piiReviewOpen, setPiiReviewOpen] = useState(false);
  const [samplesOpen, setSamplesOpen] = useState(false);
  const samplesMenuRef = useRef<HTMLDivElement>(null);
  const [editNudge, setEditNudge] = useState(false);

  useEffect(() => {
    if (!samplesOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        samplesMenuRef.current &&
        !samplesMenuRef.current.contains(e.target as Node)
      ) {
        setSamplesOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSamplesOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [samplesOpen]);
  const plainClickCountRef = useRef(0);
  const clickResetTimerRef = useRef<number | null>(null);
  const nudgeTimerRef = useRef<number | null>(null);

  const triggerEditNudge = () => {
    setEditNudge(true);
    if (nudgeTimerRef.current) window.clearTimeout(nudgeTimerRef.current);
    nudgeTimerRef.current = window.setTimeout(() => {
      setEditNudge(false);
      nudgeTimerRef.current = null;
    }, 3000);
  };

  const handleAnnotatedClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, a")) return;
    plainClickCountRef.current += 1;
    if (clickResetTimerRef.current) {
      window.clearTimeout(clickResetTimerRef.current);
    }
    clickResetTimerRef.current = window.setTimeout(() => {
      plainClickCountRef.current = 0;
      clickResetTimerRef.current = null;
    }, 2200);
    if (plainClickCountRef.current >= 2) {
      plainClickCountRef.current = 0;
      triggerEditNudge();
    }
  };

  const handleAnnotatedDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, a")) return;
    plainClickCountRef.current = 0;
    triggerEditNudge();
  };

  useEffect(() => {
    return () => {
      if (clickResetTimerRef.current) {
        window.clearTimeout(clickResetTimerRef.current);
      }
      if (nudgeTimerRef.current) {
        window.clearTimeout(nudgeTimerRef.current);
      }
    };
  }, []);

  const allPii = useMemo(() => maskPii(rawText), [rawText]);
  const piiPreview = useMemo(
    () => maskPii(rawText, allowedPiiValues),
    [rawText, allowedPiiValues]
  );
  const allowedPiiCount = allPii.maskedCount - piiPreview.maskedCount;

  const { highlightSpans, spanAliasMap } = useMemo<{
    highlightSpans: HighlightSpan[];
    spanAliasMap: Record<string, string>;
  }>(() => {
    if (!compiledBrief) return { highlightSpans: [], spanAliasMap: {} };

    const candidates: HighlightSpan[] = [];
    const contradictionTargets: Array<{ id: string; start: number; end: number }> = [];

    for (const item of compiledBrief.items) {
      if (
        item.quoteSpan &&
        item.quoteSpan.end > item.quoteSpan.start &&
        item.quoteSpan.end <= compiledBrief.sourceText.length &&
        (item.status === "confirmed" || item.status === "unclear")
      ) {
        candidates.push({
          id: `item-${item.id}`,
          start: item.quoteSpan.start,
          end: item.quoteSpan.end,
          kind: item.status === "confirmed" ? "confirmed" : "unclear",
          tooltip:
            item.status === "confirmed"
              ? `Confirmed receipt (${item.label})`
              : item.riskNote || `Unclear scope (${item.label})`,
          linkedItemId: item.id,
        });
      }
    }

    for (const c of compiledBrief.contradictions) {
      if (
        c.spanA.end > c.spanA.start &&
        c.spanA.end <= compiledBrief.sourceText.length
      ) {
        const idA = `contra-${c.id}-a`;
        contradictionTargets.push({ id: idA, start: c.spanA.start, end: c.spanA.end });
        candidates.push({
          id: idA,
          start: c.spanA.start,
          end: c.spanA.end,
          kind: "unclear",
          tooltip: `Conflict (${c.title}): "${c.quoteA}" conflicts with "${c.quoteB}"`,
        });
      }
      if (
        c.spanB.end > c.spanB.start &&
        c.spanB.end <= compiledBrief.sourceText.length
      ) {
        const idB = `contra-${c.id}-b`;
        contradictionTargets.push({ id: idB, start: c.spanB.start, end: c.spanB.end });
        candidates.push({
          id: idB,
          start: c.spanB.start,
          end: c.spanB.end,
          kind: "unclear",
          tooltip: `Conflict (${c.title}): "${c.quoteB}" conflicts with "${c.quoteA}"`,
        });
      }
    }

    for (const lex of compiledBrief.lexicalMatches) {
      if (lex.end > lex.start && lex.end <= compiledBrief.sourceText.length) {
        candidates.push({
          id: lex.id,
          start: lex.start,
          end: lex.end,
          kind: "unclear",
          tooltip: `${CATEGORY_LABELS[lex.category]}: ${lex.riskReason}`,
        });
      }
    }

    const piiSpans: HighlightSpan[] = [];
    if (piiEnabled) {
      const sourcePii = maskPii(compiledBrief.sourceText);
      for (const rep of sourcePii.replacements) {
        piiSpans.push({
          id: `pii-${rep.originalStart}-${rep.originalEnd}`,
          start: rep.originalStart,
          end: rep.originalEnd,
          kind: "pii",
          piiToken: rep.token,
          tooltip: `Protected locally as ${rep.token} before API calls`,
        });
      }
    }

    candidates.sort((a, b) => {
      if (a.start !== b.start) return a.start - b.start;
      if (a.linkedItemId && !b.linkedItemId) return -1;
      if (!a.linkedItemId && b.linkedItemId) return 1;
      return b.end - b.start - (a.end - a.start);
    });

    const tokens = extractDesignTokens(compiledBrief.sourceText);
    const colorSpans: HighlightSpan[] = tokens.colors.map((c) => ({
      id: `color-${c.start}-${c.end}`,
      start: c.start,
      end: c.end,
      kind: "color",
      colorHex: c.previewCss,
      tooltip: `Design color token: ${c.raw}`,
    }));

    const fontSpans: HighlightSpan[] = tokens.fonts.map((f) => ({
      id: `font-${f.start}-${f.end}`,
      start: f.start,
      end: f.end,
      kind: "font",
      tooltip: `Typography font requested: ${f.name}`,
    }));

    const currencySpans: HighlightSpan[] = [];
    const currencyRe =
      /(?:(?:₹|\$|€|£|\b(?:rs\.?|inr|usd|eur|gbp)\b)\s?\d+(?:,\d{2,3})*(?:\.\d+)?(?:\s?(?:k|lakh|lakhs|cr|crore)\b)?|(?<![\d,])\d+(?:,\d{2,3})*(?:\.\d+)?(?:\s?(?:k|lakh|lakhs|cr|crore)\b)?\s*(?:\b(?:rupees|rupee|rs\.?|inr|dollars|dollar|usd|euros|euro|eur|pounds|pound|gbp)\b|\/-))/gi;
    const unclearBudgetSpans = compiledBrief.items
      .filter((item) => item.pillar === "constraints" && item.status === "unclear" && item.quoteSpan)
      .map((item) => item.quoteSpan!);
    for (const m of compiledBrief.sourceText.matchAll(currencyRe)) {
      if (m.index !== undefined) {
        const cleaned = m[0].replace(/[,.;:!?]+$/, "");
        if (!cleaned) continue;
        const spanEnd = m.index + cleaned.length;
        const overlapsUnclearBudget = unclearBudgetSpans.some(
          (s) => s.start < spanEnd && s.end > m.index!
        );
        currencySpans.push({
          id: `cur-${m.index}-${spanEnd}`,
          start: m.index,
          end: spanEnd,
          kind: overlapsUnclearBudget ? "budget_unclear" : "budget",
          tooltip: overlapsUnclearBudget
            ? `Unclear or approximate budget figure: ${cleaned.trim()}`
            : `Currency / rate figure: ${cleaned.trim()}`,
        });
      }
    }

    const baseNonOverlapping: HighlightSpan[] = [];
    let cursor = 0;
    for (const span of candidates) {
      if (span.start >= cursor && span.end > span.start) {
        baseNonOverlapping.push(span);
        cursor = span.end;
      }
    }

    // Deduplicate priority spans (PII > color > font > budget) so characters never render twice
    const rawPriority = [...piiSpans, ...colorSpans, ...fontSpans, ...currencySpans].sort(
      (a, b) => {
        if (a.start !== b.start) return a.start - b.start;
        const rank = (k: HighlightSpan["kind"]) =>
          k === "pii" ? 0 : k === "color" ? 1 : k === "font" ? 2 : 3;
        return rank(a.kind) - rank(b.kind);
      }
    );
    const prioritySpans: HighlightSpan[] = [];
    let pCursor = 0;
    for (const p of rawPriority) {
      if (p.start >= pCursor && p.end > p.start) {
        prioritySpans.push(p);
        pCursor = p.end;
      }
    }
    const buildAliasMap = (spans: HighlightSpan[]): Record<string, string> => {
      const map: Record<string, string> = {};
      const allTargets: Array<{ id: string; start: number; end: number }> = [
        ...contradictionTargets,
      ];
      for (const item of compiledBrief.items) {
        if (
          item.quoteSpan &&
          item.quoteSpan.end > item.quoteSpan.start &&
          item.quoteSpan.end <= compiledBrief.sourceText.length
        ) {
          allTargets.push({
            id: `item-${item.id}`,
            start: item.quoteSpan.start,
            end: item.quoteSpan.end,
          });
        }
      }
      for (const target of allTargets) {
        const direct = spans.find((s) => s.id === target.id);
        if (direct) {
          map[target.id] = direct.id;
          continue;
        }
        const overlapping = spans.find(
          (s) => s.start < target.end && s.end > target.start
        );
        if (overlapping) {
          map[target.id] = overlapping.id;
        }
      }
      return map;
    };

    if (prioritySpans.length === 0) {
      return {
        highlightSpans: baseNonOverlapping,
        spanAliasMap: buildAliasMap(baseNonOverlapping),
      };
    }

    const result: HighlightSpan[] = [];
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
          id: `${span.id}-p${segStart}`,
          start: segStart,
          end: span.end,
        });
      }
    }

    result.push(...prioritySpans);
    result.sort((a, b) => a.start - b.start);
    return {
      highlightSpans: result,
      spanAliasMap: buildAliasMap(result),
    };
  }, [compiledBrief, piiEnabled]);

  const resolvedHighlightId = activeHighlightId
    ? spanAliasMap[activeHighlightId] ?? activeHighlightId
    : null;

  useEffect(() => {
    if (!resolvedHighlightId) return;
    const el =
      spanRefs.current[resolvedHighlightId] ||
      spanRefs.current[`item-${resolvedHighlightId}`];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [resolvedHighlightId]);

  const showAnnotated = Boolean(compiledBrief && !isEditingRaw);

  useEffect(() => {
    if (!showAnnotated) return;
    const handlePaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      const pasted = e.clipboardData?.getData("text/plain");
      if (!pasted) return;
      onChangeText(pasted.slice(0, 8000));
      onToggleEditRaw(true);
      requestAnimationFrame(() => textareaRef.current?.focus());
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [showAnnotated, onChangeText, onToggleEditRaw]);

  return (
    <section
      aria-label="Client Source Message"
      className="flex h-full min-h-0 flex-col rounded-[22px] border border-hairline bg-surface squircle-card"
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-ink">
            Client Message
          </h2>
          <span className="font-mono text-[11px] tabular-nums text-ink-muted">
            {rawText.length}/8000
          </span>
        </div>

        <div className="ml-auto flex flex-nowrap items-center gap-3">
          <div className="inline-flex items-center gap-2 text-xs text-ink-secondary">
            <Shield className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.5} />
            <span>PII Masking</span>
            <Switch
              checked={piiEnabled}
              onCheckedChange={onTogglePii}
              width={60}
              height={24}
              aria-label="Toggle client-side PII masking"
            />
          </div>
          <div
            className={`inline-flex items-center gap-2 text-xs text-ink-secondary ${
              aiFallbackReason ? "opacity-60" : ""
            }`}
            title={aiFallbackReason ?? "Run the deep AI audit when it is available."}
          >
            <span>AI Deep Audit</span>
            <Switch
              checked={aiEnabled}
              onCheckedChange={onToggleAi}
              width={60}
              height={24}
              aria-label="Toggle AI Deep Audit"
            />
          </div>

          {compiledBrief && (
            <div className="relative">
              <div
                className={`rounded-full transition-shadow duration-200 ${
                  editNudge && !isEditingRaw
                    ? "animate-pulse ring-2 ring-[var(--accent-primary)] ring-offset-2 ring-offset-surface"
                    : ""
                }`}
              >
                <Button
                  type="button"
                  variant="glass"
                  size="small"
                  onClick={() => {
                    setEditNudge(false);
                    onToggleEditRaw(!isEditingRaw);
                  }}
                >
                  {isEditingRaw ? (
                    <>
                      <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Highlights</span>
                    </>
                  ) : (
                    <>
                      <Edit3 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Edit</span>
                    </>
                  )}
                </Button>
              </div>
              {editNudge && !isEditingRaw && (
                <button
                  type="button"
                  onClick={() => {
                    setEditNudge(false);
                    onToggleEditRaw(true);
                  }}
                  className="absolute right-0 top-full z-30 mt-2 whitespace-nowrap rounded-lg border border-strong bg-accent px-2.5 py-1.5 text-[11px] font-medium text-accent-ink shadow-lg transition hover:opacity-90"
                >
                  Click Edit to modify text
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 border-b border-hairline bg-subtle/60 px-3 py-2 sm:px-4 sm:py-2.5">
        <div ref={samplesMenuRef} className="relative min-w-0">
          <button
            type="button"
            aria-expanded={samplesOpen}
            aria-haspopup="menu"
            onClick={() => setSamplesOpen((prev) => !prev)}
            className="tactile-btn inline-flex max-w-full items-center gap-1.5 rounded-md border border-hairline bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-strong sm:text-xs focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
              Samples:
            </span>
            <span className="truncate">
              {SAMPLE_BRIEFS.find((s) => s.text === rawText)?.label ??
                "Choose sample"}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-ink-secondary transition-transform duration-150 ${
                samplesOpen ? "rotate-180" : ""
              }`}
              strokeWidth={1.6}
            />
          </button>

          {samplesOpen && (
            <div
              role="menu"
              aria-label="Sample client briefs"
              className="absolute left-0 z-30 mt-1.5 w-60 rounded-xl border border-hairline bg-surface p-1.5 shadow-lg squircle-card"
            >
              {SAMPLE_BRIEFS.map((sample) => {
                const isSelected = sample.text === rawText;
                return (
                  <button
                    key={sample.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onLoadSample(sample.text);
                      setSamplesOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                      isSelected
                        ? "bg-subtle font-medium text-ink"
                        : "text-ink-secondary hover:bg-subtle/70 hover:text-ink"
                    }`}
                  >
                    <span className="truncate">{sample.label}</span>
                    {isSelected && (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenImport}
          className="tactile-btn inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-strong bg-surface px-2 py-1 text-[11px] font-medium text-ink hover:border-ink-muted sm:px-2.5 sm:text-xs focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Archive className="h-3 w-3 shrink-0 text-ink-secondary" strokeWidth={1.5} />
          <span>Import .zip / .txt</span>
        </button>

        {rawText.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onChangeText("");
              onToggleEditRaw(true);
            }}
            className="ml-auto shrink-0 whitespace-nowrap text-xs text-ink-muted transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
          >
            Clear
          </button>
        )}
      </div>

      {piiEnabled && allPii.maskedCount > 0 && (
        <div className="shrink-0 border-b border-hairline bg-[var(--ev-confirmed-bg)] text-[var(--ev-confirmed-ink)]">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs">
            <span className="flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>
                <strong>{piiPreview.maskedCount}</strong> masked locally
                {allowedPiiCount > 0 && (
                  <>
                    {" · "}
                    <strong className="text-[var(--ev-unclear-ink)]">
                      {allowedPiiCount} allowed for AI
                    </strong>
                  </>
                )}
              </span>
            </span>

            {onToggleAllowPiiValue ? (
              <button
                type="button"
                aria-expanded={piiReviewOpen}
                onClick={() => setPiiReviewOpen((v) => !v)}
                className="tactile-btn inline-flex items-center gap-1 rounded-md border border-[var(--ev-confirmed-border)] bg-surface/85 px-2 py-0.5 text-[11px] font-medium text-ink hover:border-strong focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span>{piiReviewOpen ? "Hide" : "Review API access"}</span>
                {piiReviewOpen ? (
                  <ChevronUp className="h-3 w-3" strokeWidth={1.75} />
                ) : (
                  <ChevronDown className="h-3 w-3" strokeWidth={1.75} />
                )}
              </button>
            ) : (
              <span className="text-[11px] font-medium">
                {Array.from(
                  new Set(
                    allPii.replacements.map((r) =>
                      r.token.startsWith("[EMAIL")
                        ? "Email"
                        : r.token.startsWith("[PHONE")
                        ? "Phone"
                        : r.token.startsWith("[ADDRESS")
                        ? "Address"
                        : "Link"
                    )
                  )
                ).join(" · ")}
              </span>
            )}
          </div>

          {piiReviewOpen && onToggleAllowPiiValue && (
            <div className="space-y-1.5 border-t border-[var(--ev-confirmed-border)]/70 bg-surface/95 px-4 py-2.5 text-ink">
              <p className="text-[11px] text-ink-secondary">
                Choose which detected items stay masked locally or may be sent to the AI API for analysis.
              </p>
              <div className="max-h-36 space-y-1 overflow-y-auto pr-0.5">
                {allPii.replacements.map((rep) => {
                  const isAllowed = Boolean(
                    allowedPiiValues?.has(rep.original)
                  );
                  const kindLabel = rep.token.startsWith("[EMAIL")
                    ? "Email"
                    : rep.token.startsWith("[PHONE")
                    ? "Phone"
                    : rep.token.startsWith("[ADDRESS")
                    ? "Address"
                    : "Link";
                  return (
                    <div
                      key={`${rep.token}-${rep.originalStart}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-hairline bg-subtle/40 px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="mr-1.5 font-mono text-[10px] font-medium text-ink-muted">
                          {kindLabel}
                        </span>
                        <span className="truncate font-mono text-ink">
                          {rep.original}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleAllowPiiValue(rep.original)}
                        className={`tactile-btn inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium transition ${
                          isAllowed
                            ? "border-[var(--ev-unclear-border)] bg-[var(--ev-unclear-bg)] text-[var(--ev-unclear-ink)]"
                            : "border-[var(--ev-override-border)] bg-[var(--ev-override-bg)] text-[var(--ev-override-ink)]"
                        }`}
                      >
                        {isAllowed ? (
                          <>
                            <Send className="h-2.5 w-2.5" strokeWidth={1.75} />
                            <span>Sent to AI</span>
                          </>
                        ) : (
                          <>
                            <Lock className="h-2.5 w-2.5" strokeWidth={1.75} />
                            <span>Masked</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 flex-col p-3.5 sm:p-4">
        {showAnnotated && compiledBrief ? (
          <Tooltip.Provider delayDuration={150}>
            <div
              onClick={handleAnnotatedClick}
              onDoubleClick={handleAnnotatedDoubleClick}
              className="min-h-0 flex-1 cursor-text overflow-y-auto overscroll-contain whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-xl border border-hairline/60 bg-subtle/25 p-3.5 pb-24 text-sm leading-[2.1] text-ink lg:pb-3.5"
            >
              {(() => {
                const text = compiledBrief.sourceText;
                const nodes: React.ReactNode[] = [];
                let cursor = 0;

                for (const span of highlightSpans) {
                  if (span.start > cursor) {
                    nodes.push(
                      <span key={`t-${cursor}`}>
                        {text.slice(cursor, span.start)}
                      </span>
                    );
                  }

                  const isActive =
                    resolvedHighlightId === span.id ||
                    (span.linkedItemId &&
                      resolvedHighlightId === `item-${span.linkedItemId}`);

                  const originalSlice = text.slice(span.start, span.end);
                  const isPiiAllowedForApi =
                    span.kind === "pii" &&
                    Boolean(allowedPiiValues?.has(originalSlice));

                  const isIconChip =
                    span.kind === "color" ||
                    span.kind === "font" ||
                    span.kind === "pii";

                  const baseClass =
                    span.kind === "color" || span.kind === "font"
                      ? "bg-subtle/95 text-ink border border-strong/70 rounded-md [box-decoration-break:clone] px-1.5 py-[2px] mx-[1px] font-mono text-[12px] leading-[1.25]"
                      : span.kind === "budget"
                        ? "bg-[var(--ev-confirmed-bg)] text-[var(--ev-confirmed-ink)] border border-[var(--ev-confirmed-border)] rounded-md [box-decoration-break:clone] px-1.5 py-[2px] mx-[1px] font-mono text-[12px] leading-[1.25]"
                        : span.kind === "budget_unclear"
                          ? "bg-[var(--ev-unclear-bg)] text-[var(--ev-unclear-ink)] border border-[var(--ev-unclear-border)] rounded-md [box-decoration-break:clone] px-1.5 py-[2px] mx-[1px] font-mono text-[12px] leading-[1.25]"
                          : span.kind === "pii"
                            ? isPiiAllowedForApi
                              ? "bg-[var(--ev-unclear-bg)] text-[var(--ev-unclear-ink)] border border-dashed border-[var(--ev-unclear-border)] rounded-md [box-decoration-break:clone] px-1.5 py-[2px] mx-[1px] font-mono text-[12px] leading-[1.25]"
                              : "bg-[var(--ev-override-bg)] text-[var(--ev-override-ink)] border border-dashed border-[var(--ev-override-border)] rounded-md [box-decoration-break:clone] px-1.5 py-[2px] mx-[1px] font-mono text-[12px] leading-[1.25]"
                            : span.kind === "confirmed"
                              ? "bg-[var(--ev-confirmed-bg)] text-[var(--ev-confirmed-ink)] ring-1 ring-inset ring-[var(--ev-confirmed-border)] rounded-md [box-decoration-break:clone] px-1.5 py-[1.5px] mx-[1px] text-[13px] leading-[1.25]"
                              : "bg-[var(--ev-unclear-bg)] text-[var(--ev-unclear-ink)] ring-1 ring-inset ring-[var(--ev-unclear-border)] rounded-md [box-decoration-break:clone] px-1.5 py-[1.5px] mx-[1px] text-[13px] leading-[1.25]";

                  nodes.push(
                    <Tooltip.Root key={span.id}>
                      <Tooltip.Trigger asChild>
                        <button
                          type="button"
                          ref={(el) => {
                            spanRefs.current[span.id] = el;
                            if (span.linkedItemId) {
                              spanRefs.current[`item-${span.linkedItemId}`] =
                                el;
                            }
                          }}
                          onClick={() => {
                            if (span.kind === "pii" && onToggleAllowPiiValue) {
                              onToggleAllowPiiValue(originalSlice);
                              return;
                            }
                            onSelectSpan(span.linkedItemId ?? null, span.id);
                          }}
                          className={`${
                            isIconChip
                              ? "inline-flex items-center align-baseline"
                              : "inline align-baseline"
                          } cursor-pointer text-left transition ${baseClass} ${
                            isActive ? "animate-quote-pulse ring-2 ring-ink" : ""
                          } focus-visible:ring-2 focus-visible:ring-accent`}
                        >
                          {span.kind === "color" && span.colorHex && (
                            <span
                              aria-hidden="true"
                              className="mr-1 inline-block h-2.5 w-2.5 rounded-[3px] border border-ink/30 align-middle"
                              style={{ backgroundColor: span.colorHex }}
                            />
                          )}
                          {span.kind === "font" && (
                            <span className="mr-1 inline-flex align-middle opacity-70">
                              <Type className="h-2.5 w-2.5" strokeWidth={1.75} />
                            </span>
                          )}
                          {span.kind === "pii" && (
                            <span className="mr-1 inline-flex align-middle opacity-80">
                              {isPiiAllowedForApi ? (
                                <Send className="h-2.5 w-2.5" strokeWidth={1.75} />
                              ) : (
                                <Lock className="h-2.5 w-2.5" strokeWidth={1.75} />
                              )}
                            </span>
                          )}
                          {originalSlice}
                        </button>
                      </Tooltip.Trigger>
                      <Tooltip.Portal>
                        <Tooltip.Content
                          sideOffset={6}
                          className="z-50 max-w-xs rounded-lg border border-hairline bg-ink px-2.5 py-1.5 text-xs leading-snug text-accent-ink"
                        >
                          {span.kind === "pii" ? (
                            <div className="space-y-1">
                              <div>
                                {isPiiAllowedForApi
                                  ? `Sent to AI API on audit (${originalSlice}).`
                                  : `Masked locally as ${span.piiToken}. Not sent to AI.`}
                              </div>
                              {onToggleAllowPiiValue && (
                                <div className="font-mono text-[10px] opacity-80">
                                  {isPiiAllowedForApi
                                    ? "Click to mask locally again"
                                    : "Click to allow sending to AI API"}
                                </div>
                              )}
                            </div>
                          ) : (
                            span.tooltip
                          )}
                          <Tooltip.Arrow className="fill-ink" />
                        </Tooltip.Content>
                      </Tooltip.Portal>
                    </Tooltip.Root>
                  );

                  cursor = span.end;
                }

                if (cursor < text.length) {
                  nodes.push(
                    <span key={`t-end`}>{text.slice(cursor)}</span>
                  );
                }

                return nodes;
              })()}
            </div>
          </Tooltip.Provider>
        ) : (
          <div className="relative flex min-h-0 flex-1 flex-col">
            <textarea
              ref={textareaRef}
              value={rawText}
              onChange={(e) => onChangeText(e.target.value.slice(0, 8000))}
              onKeyDown={(e) => {
                if (
                  (e.metaKey || e.ctrlKey) &&
                  e.key === "Enter" &&
                  rawText.trim() &&
                  !isAnalyzing
                ) {
                  e.preventDefault();
                  onAudit();
                }
              }}
              placeholder="Paste a raw client WhatsApp chat, email, or click + for voice, screenshot, or files..."
              aria-label="Raw client message input"
              className="min-h-0 h-full w-full flex-1 resize-none rounded-xl border border-hairline bg-subtle/50 p-3.5 pb-28 text-sm leading-relaxed text-ink placeholder:text-ink-muted focus:border-strong focus:bg-surface focus-visible:ring-2 focus-visible:ring-accent lg:pb-14"
            />
            <div className="absolute bottom-[5.5rem] left-3 z-20 lg:bottom-3">
              <SourceAttachMenu
                byokSettings={byokSettings}
                onOpenChatImport={onOpenImport}
                onInsertText={(inserted, mode) => {
                  const latestText = rawTextRef.current;
                  const next =
                    mode === "replace" || !latestText.trim()
                      ? inserted
                      : `${latestText.trimEnd()}\n${inserted}`;
                  const bounded = next.slice(0, 8000);
                  rawTextRef.current = bounded;
                  onChangeText(bounded);
                  requestAnimationFrame(() => textareaRef.current?.focus());
                }}
              />
            </div>
          </div>
        )}
      </div>

      <div className="hidden shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-hairline px-3.5 py-2.5 sm:px-4 lg:flex lg:py-3">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs border border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)]" />
            Confirmed quote
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs border border-[var(--ev-unclear-border)] bg-[var(--ev-unclear-bg)]" />
            Unclear risk
          </span>
          {piiEnabled && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs border border-dashed border-[var(--ev-override-border)] bg-[var(--ev-override-bg)]" />
              Masked (local)
            </span>
          )}
          {piiEnabled && allowedPiiCount > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs border border-dashed border-[var(--ev-unclear-border)] bg-[var(--ev-unclear-bg)]" />
              Sent to AI
            </span>
          )}
          {compiledBrief && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] border border-hairline bg-subtle" />
                Color / Font
              </span>
            </>
          )}
        </div>

        <div className="ml-auto hidden items-center gap-1.5 lg:flex">
          {compiledBrief?.mode === "ai_verified" && onOpenRerun && (
            <button
              type="button"
              onClick={onOpenRerun}
              disabled={isAnalyzing}
              title="Rerun AI audit with model & thinking options"
              aria-label="Rerun AI audit with options"
              className="tactile-btn inline-flex h-8 w-8 items-center justify-center rounded-lg border border-hairline bg-surface/90 text-ink-secondary transition hover:border-strong hover:text-ink disabled:opacity-50"
            >
              <RotateCw
                className={`h-3.5 w-3.5 ${isAnalyzing ? "animate-spin" : ""}`}
                strokeWidth={1.5}
              />
            </button>
          )}
          <Button
            type="button"
            variant="prominent"
            size="small"
            tint="var(--accent-primary)"
            onClick={onAudit}
            disabled={isAnalyzing || !rawText.trim()}
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>
              {isAnalyzing
                ? "Auditing..."
                : compiledBrief
                ? "Re-Audit Brief"
                : "Audit Brief"}
            </span>
            <kbd className="hidden rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] sm:inline">
              ⌘↵
            </kbd>
          </Button>
        </div>
      </div>
    </section>
  );
}
