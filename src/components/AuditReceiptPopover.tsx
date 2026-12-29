"use client";

import { FileSearch, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CompiledBrief } from "@/domain/verifier";

interface AuditReceiptPopoverProps {
  brief: CompiledBrief;
}

export function AuditReceiptPopover({ brief }: AuditReceiptPopoverProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  const telemetry = brief.telemetry;
  const verifiedQuotes = brief.items.filter(
    (item) => item.status === "confirmed" && Boolean(item.verbatimQuote)
  ).length;
  const modeLabel =
    brief.mode === "ai_verified"
      ? "AI Verified"
      : "Offline Deterministic Fallback";
  const providerModel = telemetry
    ? `${telemetry.providerUsed} / ${telemetry.modelUsed}`
    : brief.providerLabel;

  return (
    <div ref={containerRef} className="no-print relative inline-block align-middle">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Toggle audit receipt telemetry"
        className="ml-1.5 inline-flex items-center gap-1 rounded border border-hairline bg-surface px-2 py-0.5 font-mono text-[10px] font-medium text-ink-secondary transition hover:border-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <FileSearch className="h-3 w-3 shrink-0" strokeWidth={1.5} />
        <span>Audit Receipt</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Engine Proof Receipt"
          className="absolute left-0 top-full z-40 mt-2 w-[min(92vw,320px)] rounded-xl border border-hairline bg-surface p-3.5 text-left shadow-lg [[data-theme=dark]_&]:border-white/10"
        >
          <div className="flex items-center justify-between gap-2 border-b border-hairline pb-2">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink">
              Engine Proof
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close audit receipt"
              className="inline-flex h-5 w-5 items-center justify-center rounded text-ink-muted hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <X className="h-3 w-3" strokeWidth={1.5} />
            </button>
          </div>

          <dl className="mt-2.5 space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-ink-muted">Execution Mode</dt>
              <dd className="font-mono font-medium text-ink">{modeLabel}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-ink-muted">Provider / Model</dt>
              <dd className="truncate font-mono text-ink" title={providerModel}>
                {providerModel}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-ink-muted">Failover Hops</dt>
              <dd className="font-mono text-ink">
                {telemetry ? telemetry.failoverHops : 0}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-ink-muted">Schema Repaired</dt>
              <dd className="font-mono text-ink">
                {telemetry?.repairedSchema ? "Yes" : "No"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-ink-muted">Cache Source</dt>
              <dd className="font-mono text-ink">
                {telemetry?.cacheHit ? "Public Sample" : "Live"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-ink-muted">Verified Quotes</dt>
              <dd className="font-mono text-[var(--ev-confirmed-ink)]">
                {verifiedQuotes}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-ink-muted">Downgraded Claims</dt>
              <dd className="font-mono text-[var(--ev-unclear-ink)]">
                {brief.downgradedHallucinations}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-ink-muted">Stage 2 Latency</dt>
              <dd className="font-mono text-ink">
                {telemetry ? `${telemetry.latencyMs} ms` : "Local (0 ms)"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-hairline pt-1.5">
              <dt className="text-ink-muted">Server Persistence</dt>
              <dd className="font-mono text-[var(--ev-confirmed-ink)]">
                Zero (Active)
              </dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
