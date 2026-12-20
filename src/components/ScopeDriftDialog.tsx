"use client";

import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  GitCompareArrows,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  analyzeScopeDrift,
  formatChangeOrderMessage,
  type DriftKind,
} from "@/domain/scope-drift";

interface ScopeDriftDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  baselineText: string;
  projectTitle: string;
}

const KIND_LABELS: Record<DriftKind, string> = {
  new_feature: "New Capability",
  new_integration: "New Integration",
  timeline_shift: "Timeline Shift",
  budget_change: "Budget Change",
  design_addition: "Design Addition",
  scope_minimizer: "Scope Creep Cue",
};

const SAMPLE_FOLLOW_UP =
  "Hey! One small thing, can you also add a real-time chat, Stripe subscriptions, and push launch to by Friday? We also want to use #0F172A with Clash Display.";

export function ScopeDriftDialog({
  open,
  onOpenChange,
  baselineText,
  projectTitle,
}: ScopeDriftDialogProps) {
  const [followUpText, setFollowUpText] = useState("");
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const report = useMemo(
    () => analyzeScopeDrift(baselineText, followUpText),
    [baselineText, followUpText]
  );

  const handleCopyChangeOrder = async () => {
    const message = formatChangeOrderMessage(projectTitle, report);
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/45 backdrop-blur-sm" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] border border-hairline/90 bg-surface/95 text-ink shadow-[0_-16px_50px_-12px_rgba(0,0,0,0.28)] backdrop-blur-2xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:max-h-[88vh] sm:w-[calc(100%-2rem)] sm:max-w-2xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[24px] sm:shadow-[0_24px_70px_-16px_rgba(0,0,0,0.35)] squircle-card focus:outline-none">
          <div className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-ink/15 sm:hidden" />

          <div className="flex items-center justify-between gap-3 border-b border-hairline bg-subtle/50 px-4 py-3 sm:px-5 sm:py-3.5">
            <div className="min-w-0">
              <Dialog.Title className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-ink sm:text-sm">
                <GitCompareArrows className="h-4 w-4 shrink-0 text-ink-secondary" strokeWidth={1.5} />
                <span className="truncate">Scope Drift &amp; Change Order</span>
              </Dialog.Title>
              <Dialog.Description className="truncate text-[11px] text-ink-secondary">
                Compare a follow-up client message against your baseline brief ({projectTitle}).
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close scope drift dialog"
                className="tactile-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-hairline/70 bg-subtle/80 text-ink-secondary hover:bg-subtle hover:text-ink"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </Dialog.Close>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="scope-drift-input"
                  className="text-xs font-medium text-ink"
                >
                  New Follow-Up Client Message
                </label>
                <button
                  type="button"
                  onClick={() => setFollowUpText(SAMPLE_FOLLOW_UP)}
                  className="tactile-btn rounded-md border border-hairline bg-subtle/70 px-2 py-0.5 text-[11px] font-medium text-ink-secondary hover:border-strong hover:text-ink"
                >
                  Try sample drift
                </button>
              </div>
              <textarea
                id="scope-drift-input"
                value={followUpText}
                onChange={(e) => setFollowUpText(e.target.value.slice(0, 6000))}
                placeholder='Paste a follow-up WhatsApp or email like "Can you also add Stripe and push launch to Friday?"'
                rows={4}
                className="mt-2 w-full resize-y rounded-xl border border-hairline bg-subtle/40 p-3 text-sm leading-relaxed text-ink placeholder:text-ink-muted focus:border-strong focus:bg-surface focus-visible:ring-2 focus-visible:ring-accent"
              />
            </div>

            {followUpText.trim().length > 0 && (
              <div className="space-y-3">
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3.5 text-xs ${
                    report.verdict === "Change Order Required"
                      ? "border-[var(--ev-missing-border)] bg-[var(--ev-missing-bg)] text-[var(--ev-missing-ink)]"
                      : report.verdict === "Minor Clarification"
                        ? "border-[var(--ev-unclear-border)] bg-[var(--ev-unclear-bg)] text-[var(--ev-unclear-ink)]"
                        : "border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] text-[var(--ev-confirmed-ink)]"
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {report.verdict === "No Drift Detected" ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                    )}
                    <div>
                      <div className="font-semibold">{report.verdict}</div>
                      <p className="mt-0.5 text-[11px] opacity-90">
                        {report.recommendedAction}
                      </p>
                    </div>
                  </div>
                  {report.estimatedBufferPct > 0 && (
                    <span className="rounded-md border border-current/25 bg-surface/40 px-2 py-0.5 font-mono text-[11px] font-semibold">
                      +{report.estimatedBufferPct}% Buffer
                    </span>
                  )}
                </div>

                {report.items.length > 0 && (
                  <div className="space-y-2">
                    {report.items.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-hairline bg-subtle/30 p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-ink">
                            &ldquo;{item.term}&rdquo;
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium ${
                              item.severity === "high"
                                ? "border-[var(--ev-missing-border)] bg-[var(--ev-missing-bg)] text-[var(--ev-missing-ink)]"
                                : item.severity === "medium"
                                  ? "border-[var(--ev-unclear-border)] bg-[var(--ev-unclear-bg)] text-[var(--ev-unclear-ink)]"
                                  : "border-hairline bg-surface text-ink-secondary"
                            }`}
                          >
                            {KIND_LABELS[item.kind]}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-ink-secondary">
                          {item.reason}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-hairline bg-subtle/50 px-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3 sm:px-5 sm:py-3.5">
            <span className="hidden text-[11px] text-ink-muted sm:inline">
              100% local diff. Nothing sent to any server.
            </span>
            <div className="flex w-full gap-2 sm:w-auto">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="tactile-btn inline-flex h-10 flex-1 items-center justify-center rounded-xl border border-hairline bg-surface px-3.5 text-xs font-medium text-ink-secondary hover:bg-subtle sm:h-auto sm:flex-none sm:rounded-lg sm:py-2"
                >
                  Close
                </button>
              </Dialog.Close>
              <button
                type="button"
                disabled={!followUpText.trim()}
                onClick={handleCopyChangeOrder}
                className="tactile-btn inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-medium text-accent-ink hover:opacity-90 disabled:opacity-45 sm:h-auto sm:flex-none sm:rounded-lg sm:py-2"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Copied Reply</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Copy Change Order</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
