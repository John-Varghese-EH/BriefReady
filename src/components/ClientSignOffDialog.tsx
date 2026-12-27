"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Check, Copy, FileCheck2, ShieldCheck, X } from "lucide-react";
import { useMemo, useState } from "react";
import { PILLAR_META } from "@/domain/schemas";
import {
  applyClientSignOff,
  buildShareHash,
  verifyClientSignOff,
} from "@/domain/share-link";
import type { CompiledBrief } from "@/domain/verifier";

interface ClientSignOffDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  brief: CompiledBrief | null;
  scrubPii: boolean;
  allowlist: string[];
  onSignedBrief: (signed: CompiledBrief, signedUrl: string) => void;
}

export function ClientSignOffDialog({
  open,
  onOpenChange,
  brief,
  scrubPii,
  allowlist,
  onSignedBrief,
}: ClientSignOffDialogProps) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [signerName, setSignerName] = useState("");
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openItems = useMemo(() => {
    if (!brief) return [];
    return brief.items.filter(
      (i) => i.status === "missing" || i.status === "unclear"
    );
  }, [brief]);

  const existingSignOff = useMemo(() => {
    if (!brief) return null;
    const status = verifyClientSignOff(brief);
    return status.signed && status.valid ? status.record : null;
  }, [brief]);

  const handleConfirmAndCopy = async () => {
    if (!brief) return;
    setError(null);
    const trimmedName = signerName.trim();
    if (!trimmedName) {
      setError("Enter your name or company name to generate a verified sign-off link.");
      return;
    }
    try {
      const signed = applyClientSignOff(brief, answers, trimmedName);
      const hash = buildShareHash(signed, { scrubPii, allowlist });
      const url = `${window.location.origin}${window.location.pathname}${hash}`;
      onSignedBrief(signed, url);
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        // Clipboard may be unavailable in restricted contexts; URL is still displayed below.
      }
      setCopiedUrl(url);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not generate client sign-off."
      );
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          setError(null);
          setCopiedUrl(null);
        }
        onOpenChange(nextOpen);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/45 backdrop-blur-sm" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] w-full overflow-y-auto rounded-t-[28px] border border-hairline/90 bg-surface/95 p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-ink shadow-[0_-16px_50px_-12px_rgba(0,0,0,0.28)] backdrop-blur-2xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:max-h-[86vh] sm:w-[calc(100%-2rem)] sm:max-w-xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[24px] sm:p-6 sm:shadow-[0_24px_70px_-16px_rgba(0,0,0,0.35)] squircle-card focus:outline-none">
          <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-ink/15 sm:hidden" />
          <div className="flex items-start justify-between gap-3 border-b border-hairline pb-3.5 sm:gap-4 sm:pb-4">
            <div className="min-w-0">
              <Dialog.Title className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-ink sm:text-base">
                <FileCheck2 className="h-4 w-4 shrink-0 text-ink-secondary" strokeWidth={1.6} />
                <span className="truncate">Interactive Client Sign-Off</span>
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-ink-secondary">
                Confirm open scope items without login and generate a tamper-checked confirmation link.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close client sign-off"
                className="tactile-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-hairline/70 bg-subtle/80 text-ink-secondary hover:bg-subtle hover:text-ink"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </Dialog.Close>
          </div>

          {!brief ? (
            <div className="mt-5 rounded-xl border border-hairline bg-subtle p-4 text-xs text-ink-secondary">
              Run an audit first to enable client review and sign-off.
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              {existingSignOff && (
                <div className="flex items-start gap-2.5 rounded-xl border border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] p-3 text-xs text-[var(--ev-confirmed-ink)]">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                  <div>
                    <p className="font-semibold">
                      Signed by {existingSignOff.signerName}
                    </p>
                    <p className="mt-0.5 text-[11px] opacity-85">
                      Fingerprint <code className="font-mono">SIG-{existingSignOff.digest.slice(0, 12)}</code> ·{" "}
                      {existingSignOff.resolvedCount}/{existingSignOff.totalCount} items confirmed
                    </p>
                  </div>
                </div>
              )}

              {openItems.length === 0 ? (
                <div className="rounded-xl border border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] p-3.5 text-xs text-[var(--ev-confirmed-ink)]">
                  All {brief.items.length} scope items are already confirmed. Add your name below to lock the verified sign-off link.
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                    Open Scope Items ({openItems.length} remaining)
                  </p>
                  {openItems.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-hairline bg-subtle/45 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">
                          {PILLAR_META[item.pillar].label}: {item.label}
                        </span>
                        <span className="rounded-full border border-[var(--ev-unclear-border)] bg-[var(--ev-unclear-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--ev-unclear-ink)]">
                          {item.status === "missing" ? "Missing" : "Unclear"}
                        </span>
                      </div>
                      {item.riskNote && (
                        <p className="mt-1 text-[11px] text-ink-secondary">
                          {item.riskNote}
                        </p>
                      )}
                      <input
                        type="text"
                        value={answers[item.id] ?? ""}
                        onChange={(e) =>
                          setAnswers((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        placeholder="Type confirmed specification (leave blank to keep open)"
                        className="mt-2 w-full rounded-lg border border-strong bg-surface px-3 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-xl border border-hairline bg-subtle/50 p-3.5">
                <label
                  htmlFor="client-signer-name"
                  className="block text-xs font-semibold text-ink"
                >
                  Confirmed By (Full Name or Company)
                </label>
                <input
                  id="client-signer-name"
                  type="text"
                  value={signerName}
                  onChange={(e) => {
                    setError(null);
                    setSignerName(e.target.value);
                  }}
                  placeholder="e.g. Priya Sharma, Founder at Acme Labs"
                  className="mt-2 w-full rounded-lg border border-strong bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                />
                <p className="mt-1.5 text-[11px] text-ink-muted">
                  Zero server storage: your answers and integrity digest are encoded directly into the share URL.
                </p>
              </div>

              {error && (
                <div className="rounded-lg border border-[var(--ev-missing-border)] bg-[var(--ev-missing-bg)] p-3 text-xs text-[var(--ev-missing-ink)]">
                  {error}
                </div>
              )}

              {copiedUrl && (
                <div className="space-y-2 rounded-xl border border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] p-3 text-xs text-[var(--ev-confirmed-ink)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Check className="h-3.5 w-3.5" strokeWidth={2} />
                      Signed confirmation link copied to clipboard
                    </span>
                    <button
                      type="button"
                      onClick={() => void navigator.clipboard?.writeText(copiedUrl)}
                      className="tactile-btn inline-flex items-center gap-1 rounded-md border border-current/25 px-2 py-0.5 text-[11px] font-medium"
                    >
                      <Copy className="h-3 w-3" strokeWidth={1.6} />
                      Copy Again
                    </button>
                  </div>
                  <p className="truncate font-mono text-[10px] opacity-80">
                    {copiedUrl}
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="mt-6 flex justify-end gap-2 border-t border-hairline pt-4">
            <Dialog.Close asChild>
              <button
                type="button"
                className="tactile-btn rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary hover:bg-subtle"
              >
                Close
              </button>
            </Dialog.Close>
            <button
              type="button"
              disabled={!brief}
              onClick={() => void handleConfirmAndCopy()}
              className="tactile-btn inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-accent-ink hover:opacity-90 disabled:opacity-45"
            >
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
              Sign &amp; Copy Verified Link
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
