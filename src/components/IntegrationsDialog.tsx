"use client";

import * as Dialog from "@radix-ui/react-dialog";
import {
  ExternalLink,
  Mail,
  MessageSquare,
  Send,
  Share2,
  X,
} from "lucide-react";
import { useState } from "react";
import {
  formatEmailQuestions,
  formatMarkdownBrief,
  formatWhatsAppQuestions,
} from "@/domain/exporters";
import type { AppPreferences } from "@/domain/preferences";
import type { CompiledBrief } from "@/domain/verifier";

interface IntegrationsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  brief: CompiledBrief | null;
  selectedQuestionIds: Set<string>;
  preferences: AppPreferences;
}

export function IntegrationsDialog({
  open,
  onOpenChange,
  brief,
  selectedQuestionIds,
  preferences,
}: IntegrationsDialogProps) {
  const [waPhone, setWaPhone] = useState("");
  const [emailTo, setEmailTo] = useState("");
  const [webhookProvider, setWebhookProvider] = useState<
    "slack" | "discord" | "custom"
  >("slack");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [sending, setSending] = useState(false);
  const [webhookStatus, setWebhookStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const activeSavedWebhook =
    webhookProvider === "slack"
      ? preferences.slackWebhookUrl
      : webhookProvider === "discord"
      ? preferences.discordWebhookUrl
      : preferences.customWebhookUrl;

  const effectiveWebhookUrl = webhookUrl || activeSavedWebhook;

  const openWhatsApp = () => {
    if (!brief) return;
    const text = formatWhatsAppQuestions(brief, selectedQuestionIds);
    let digits = waPhone.replace(/\D/g, "");
    if (digits.length === 10 && preferences.defaultCountryCode) {
      digits = `${preferences.defaultCountryCode}${digits}`;
    }
    const url = digits
      ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const openEmailClient = () => {
    if (!brief) return;
    const full = formatEmailQuestions(brief, selectedQuestionIds);
    const subject = `Quick clarifications before quoting: ${brief.projectTitle}`;
    const body = full.replace(/^Subject:.*\n\n?/, "");
    const url = `mailto:${encodeURIComponent(emailTo.trim())}?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(body)}`;
    window.location.href = url;
  };

  const sendWebhook = async () => {
    if (!brief || !effectiveWebhookUrl.trim()) return;
    setSending(true);
    setWebhookStatus(null);
    try {
      const res = await fetch("/api/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          webhookUrl: effectiveWebhookUrl.trim(),
          provider: webhookProvider,
          projectTitle: brief.projectTitle,
          summary: brief.summary,
          readinessScore: brief.readinessScore,
          providerLabel: brief.providerLabel,
          p0Questions: brief.questions
            .filter((q) => q.priority === "P0")
            .map((q) => q.question),
          contradictions: brief.contradictions.map((c) => c.title),
          markdownBrief: formatMarkdownBrief(brief),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setWebhookStatus({
          ok: false,
          message: data.error || "Webhook delivery failed.",
        });
      } else {
        setWebhookStatus({
          ok: true,
          message: `Delivered brief to ${webhookProvider.toUpperCase()} webhook.`,
        });
      }
    } catch {
      setWebhookStatus({
        ok: false,
        message: "Network error delivering webhook.",
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/35 backdrop-blur-xs" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[88vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-hairline bg-surface p-6 text-ink squircle-card focus:outline-none">
          <div className="flex items-start justify-between gap-4 border-b border-hairline pb-4">
            <div>
              <Dialog.Title className="flex items-center gap-2 text-base font-semibold text-ink">
                <Share2 className="h-4 w-4 text-ink-secondary" strokeWidth={1.5} />
                App Integrations &amp; Handoff
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-ink-secondary">
                Send verified briefs and P0 client questions directly to WhatsApp, Email, Slack, Discord, or custom webhooks.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close integrations"
                className="tactile-btn rounded-lg p-1 text-ink-secondary hover:bg-subtle hover:text-ink"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </Dialog.Close>
          </div>

          {!brief ? (
            <div className="mt-5 rounded-xl border border-hairline bg-subtle p-4 text-xs text-ink-secondary">
              Audit a client message first to unlock direct WhatsApp, Email, and Webhook handoffs.
            </div>
          ) : (
            <div className="mt-5 space-y-5">
              {/* WhatsApp Direct */}
              <div className="rounded-xl border border-hairline bg-subtle/50 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                  <MessageSquare className="h-4 w-4" strokeWidth={1.5} />
                  <span>WhatsApp Direct Handoff</span>
                </div>
                <p className="mt-1 text-[11px] text-ink-secondary">
                  Opens WhatsApp with your grouped P0/P1 clarification reply pre-filled (zero Business API fees).
                </p>
                <div className="mt-3 flex gap-2">
                  <input
                    type="tel"
                    value={waPhone}
                    onChange={(e) => setWaPhone(e.target.value)}
                    placeholder="Optional phone (e.g. 919845012345)"
                    className="flex-1 rounded-lg border border-strong bg-surface px-3 py-1.5 font-mono text-xs text-ink"
                  />
                  <button
                    type="button"
                    onClick={openWhatsApp}
                    className="tactile-btn inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:opacity-90"
                  >
                    <span>Open WhatsApp</span>
                    <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                  </button>
                </div>
              </div>

              {/* Email Client */}
              <div className="rounded-xl border border-hairline bg-subtle/50 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                  <Mail className="h-4 w-4" strokeWidth={1.5} />
                  <span>Email Client Draft</span>
                </div>
                <div className="mt-3 flex gap-2">
                  <input
                    type="email"
                    value={emailTo}
                    onChange={(e) => setEmailTo(e.target.value)}
                    placeholder="Optional client email (e.g. founder@acme.in)"
                    className="flex-1 rounded-lg border border-strong bg-surface px-3 py-1.5 text-xs text-ink"
                  />
                  <button
                    type="button"
                    onClick={openEmailClient}
                    className="tactile-btn inline-flex items-center gap-1.5 rounded-lg border border-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-ink-muted"
                  >
                    <span>Compose Email</span>
                    <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                  </button>
                </div>
              </div>

              {/* Slack / Discord / Custom Webhook */}
              <div className="rounded-xl border border-hairline bg-subtle/50 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">
                    Slack, Discord &amp; Custom Webhook
                  </span>
                  <div className="flex gap-1">
                    {(["slack", "discord", "custom"] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setWebhookProvider(p)}
                        className={`tactile-btn rounded-md border px-2 py-0.5 text-[11px] font-medium uppercase ${
                          webhookProvider === p
                            ? "border-accent bg-accent text-accent-ink"
                            : "border-hairline bg-surface text-ink-secondary"
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="mt-1 text-[11px] text-ink-secondary">
                  Dispatches the verified Readiness Score, summary, and P0 blockers to your team channel via HTTPS.
                </p>
                <div className="mt-3 flex gap-2">
                  <input
                    type="url"
                    value={effectiveWebhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://hooks.slack.com/services/..."
                    className="flex-1 rounded-lg border border-strong bg-surface px-3 py-1.5 font-mono text-xs text-ink"
                  />
                  <button
                    type="button"
                    disabled={sending || !effectiveWebhookUrl.trim()}
                    onClick={sendWebhook}
                    className="tactile-btn inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:opacity-90 disabled:opacity-45"
                  >
                    <Send className="h-3 w-3" strokeWidth={1.5} />
                    <span>{sending ? "Sending..." : "Dispatch"}</span>
                  </button>
                </div>
                {webhookStatus && (
                  <p
                    className={`mt-2 text-xs ${
                      webhookStatus.ok
                        ? "text-[var(--ev-confirmed-ink)]"
                        : "text-[var(--ev-missing-ink)]"
                    }`}
                  >
                    {webhookStatus.message}
                  </p>
                )}
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
