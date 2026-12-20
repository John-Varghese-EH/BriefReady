"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import { Archive, Edit3, Eye, Shield, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { maskPii } from "@/domain/pii";
import { SAMPLE_BRIEFS } from "@/domain/samples";
import { CATEGORY_LABELS } from "@/domain/scanner";
import type { CompiledBrief } from "@/domain/verifier";
import { Button } from "./liquikit/button";
import { GlassSwitch } from "./liquikit/glass";

interface HighlightSpan {
  id: string;
  start: number;
  end: number;
  kind: "confirmed" | "unclear" | "pii";
  tooltip: string;
  linkedItemId?: string;
}

interface XRaySourcePaneProps {
  rawText: string;
  onChangeText: (text: string) => void;
  piiEnabled: boolean;
  onTogglePii: (enabled: boolean) => void;
  compiledBrief: CompiledBrief | null;
  isEditingRaw: boolean;
  onToggleEditRaw: (editing: boolean) => void;
  activeHighlightId: string | null;
  onSelectSpan: (itemId: string | null, spanId: string) => void;
  onAudit: () => void;
  onOpenImport: () => void;
  isAnalyzing: boolean;
}

export function XRaySourcePane({
  rawText,
  onChangeText,
  piiEnabled,
  onTogglePii,
  compiledBrief,
  isEditingRaw,
  onToggleEditRaw,
  activeHighlightId,
  onSelectSpan,
  onAudit,
  onOpenImport,
  isAnalyzing,
}: XRaySourcePaneProps) {
  const spanRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const piiPreview = useMemo(() => maskPii(rawText), [rawText]);

  const highlightSpans = useMemo<HighlightSpan[]>(() => {
    if (!compiledBrief) return [];

    const candidates: HighlightSpan[] = [];

    for (const item of compiledBrief.items) {
      if (
        item.quoteSpan &&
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

    for (const lex of compiledBrief.lexicalMatches) {
      candidates.push({
        id: lex.id,
        start: lex.start,
        end: lex.end,
        kind: "unclear",
        tooltip: `${CATEGORY_LABELS[lex.category]}: ${lex.riskReason}`,
      });
    }

    if (piiEnabled) {
      const sourcePii = maskPii(compiledBrief.sourceText);
      for (const rep of sourcePii.replacements) {
        candidates.push({
          id: `pii-${rep.originalStart}-${rep.originalEnd}`,
          start: rep.originalStart,
          end: rep.originalEnd,
          kind: "pii",
          tooltip: `Protected locally as ${rep.token} before API calls`,
        });
      }
    }

    candidates.sort((a, b) => {
      if (a.start !== b.start) return a.start - b.start;
      if (a.kind === "pii" && b.kind !== "pii") return -1;
      if (a.kind !== "pii" && b.kind === "pii") return 1;
      if (a.linkedItemId && !b.linkedItemId) return -1;
      if (!a.linkedItemId && b.linkedItemId) return 1;
      return b.end - b.start - (a.end - a.start);
    });

    const nonOverlapping: HighlightSpan[] = [];
    let cursor = 0;
    for (const span of candidates) {
      if (span.start >= cursor && span.end > span.start) {
        nonOverlapping.push(span);
        cursor = span.end;
      }
    }
    return nonOverlapping;
  }, [compiledBrief, piiEnabled]);

  useEffect(() => {
    if (!activeHighlightId) return;
    const el =
      spanRefs.current[activeHighlightId] ||
      spanRefs.current[`item-${activeHighlightId}`];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activeHighlightId]);

  const showAnnotated = Boolean(compiledBrief && !isEditingRaw);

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

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-ink-secondary">
            <Shield className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.5} />
            <span>PII Masking</span>
            <GlassSwitch
              checked={piiEnabled}
              onCheckedChange={onTogglePii}
              aria-label="Toggle client-side PII masking"
              width={56}
              height={24}
            />
          </div>

          {compiledBrief && (
            <Button
              type="button"
              variant="glass"
              size="small"
              onClick={() => onToggleEditRaw(!isEditingRaw)}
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
          )}
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-hairline bg-subtle/60 px-3 py-2 sm:px-4 sm:py-2.5">
        <span className="mr-0.5 text-[10px] font-medium uppercase tracking-wider text-ink-muted sm:mr-1 sm:text-[11px]">
          Samples:
        </span>
        {SAMPLE_BRIEFS.map((sample) => (
          <button
            key={sample.id}
            type="button"
            onClick={() => {
              onChangeText(sample.text);
              onToggleEditRaw(true);
            }}
            className="tactile-btn rounded-md border border-hairline bg-surface px-2 py-1 text-[11px] text-ink hover:border-strong sm:px-2.5 sm:text-xs focus-visible:ring-2 focus-visible:ring-accent"
          >
            {sample.label}
          </button>
        ))}
        <button
          type="button"
          onClick={onOpenImport}
          className="tactile-btn inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface px-2 py-1 text-[11px] font-medium text-ink hover:border-ink-muted sm:px-2.5 sm:text-xs focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Archive className="h-3 w-3 text-ink-secondary" strokeWidth={1.5} />
          Import .zip / .txt
        </button>
        {rawText.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onChangeText("");
              onToggleEditRaw(true);
            }}
            className="ml-auto text-xs text-ink-muted transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
          >
            Clear
          </button>
        )}
      </div>

      {piiEnabled && piiPreview.maskedCount > 0 && (
        <div className="flex items-center justify-between border-b border-hairline bg-[var(--ev-confirmed-bg)] px-4 py-2 text-xs text-[var(--ev-confirmed-ink)]">
          <span>
            <strong>{piiPreview.maskedCount}</strong> private{" "}
            {piiPreview.maskedCount === 1 ? "detail" : "details"} protected locally
          </span>
          <span className="text-[11px] font-medium">
            {Array.from(
              new Set(
                piiPreview.replacements.map((r) =>
                  r.token.startsWith("[EMAIL")
                    ? "Email"
                    : r.token.startsWith("[PHONE")
                    ? "Phone"
                    : "Link"
                )
              )
            ).join(" · ")}
          </span>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 flex-col p-3.5 sm:p-4">
        {showAnnotated && compiledBrief ? (
          <Tooltip.Provider delayDuration={150}>
            <div className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap rounded-xl border border-hairline/60 bg-subtle/25 p-3.5 pb-28 text-sm leading-7 text-ink lg:pb-3.5">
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
                    activeHighlightId === span.id ||
                    (span.linkedItemId &&
                      activeHighlightId === `item-${span.linkedItemId}`);

                  const baseClass =
                    span.kind === "pii"
                      ? "bg-[var(--ev-override-bg)] text-[var(--ev-override-ink)] border border-dashed border-[var(--ev-override-border)] rounded-md px-1"
                      : span.kind === "confirmed"
                        ? "bg-[var(--ev-confirmed-bg)] text-[var(--ev-confirmed-ink)] border-b-2 border-[#10B981]"
                        : "bg-[var(--ev-unclear-bg)] text-[var(--ev-unclear-ink)] border-b-2 border-[#F59E0B]";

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
                          onClick={() =>
                            onSelectSpan(span.linkedItemId ?? null, span.id)
                          }
                          className={`inline cursor-pointer rounded-xs px-0.5 text-left transition ${baseClass} ${
                            isActive ? "animate-quote-pulse ring-2 ring-ink" : ""
                          } focus-visible:ring-2 focus-visible:ring-accent`}
                        >
                          {text.slice(span.start, span.end)}
                        </button>
                      </Tooltip.Trigger>
                      <Tooltip.Portal>
                        <Tooltip.Content
                          sideOffset={6}
                          className="z-50 max-w-xs rounded-lg border border-hairline bg-ink px-2.5 py-1.5 text-xs leading-snug text-accent-ink"
                        >
                          {span.tooltip}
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
          <textarea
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
            placeholder="Paste a raw client WhatsApp chat, email, or discovery note here..."
            aria-label="Raw client message input"
            className="min-h-0 h-full w-full flex-1 resize-none rounded-xl border border-hairline bg-subtle/50 p-3.5 pb-28 text-sm leading-relaxed text-ink placeholder:text-ink-muted focus:border-strong focus:bg-surface focus-visible:ring-2 focus-visible:ring-accent lg:pb-3.5"
          />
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
              PII protected
            </span>
          )}
        </div>

        <div className="hidden lg:block">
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
