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
  const [webhookOverrides, setWebhookOverrides] = useState<
    Partial<Record<"slack" | "discord" | "custom", string>>
  >({});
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

  const effectiveWebhookUrl = webhookOverrides[webhookProvider] ?? activeSavedWebhook;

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
    const full = formatEmailQuestions(
      brief,
      selectedQuestionIds,
      preferences.emailSignature
    );
    const subject = `Quick clarifications before quoting: ${brief.projectTitle}`;
    const body = full.replace(/^Subject:.*\n\n?/, "");
    // Preserve literal '@' in RFC 6068 mailto addr-spec so mail clients parse recipients
    const rawEmail = emailTo.trim();
    const encodedEmail = rawEmail
      ? rawEmail
          .split("@")
          .map((part) => encodeURIComponent(part))
          .join("@")
      : "";
    const url = `mailto:${encodedEmail}?subject=${encodeURIComponent(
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
          webhookUrl: effectiveWebhookUrl.trim().slice(0, 500),
          provider: webhookProvider,
          projectTitle: brief.projectTitle.slice(0, 200),
          summary: brief.summary.slice(0, 1000),
          readinessScore: Math.min(100, Math.max(0, Math.round(brief.readinessScore))),
          providerLabel: brief.providerLabel.slice(0, 120),
          p0Questions: brief.questions
            .filter((q) => q.priority === "P0")
            .slice(0, 10)
            .map((q) => q.question.slice(0, 500)),
          contradictions: brief.contradictions
            .slice(0, 10)
            .map((c) => c.title.slice(0, 500)),
          markdownBrief: formatMarkdownBrief(brief).slice(0, 16000),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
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
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) setWebhookStatus(null);
        onOpenChange(nextOpen);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/45 backdrop-blur-sm" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] w-full overflow-y-auto rounded-t-[28px] border border-hairline/90 bg-surface/95 p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-ink shadow-[0_-16px_50px_-12px_rgba(0,0,0,0.28)] backdrop-blur-2xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:max-h-[86vh] sm:w-[calc(100%-2rem)] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[24px] sm:p-6 sm:shadow-[0_24px_70px_-16px_rgba(0,0,0,0.35)] squircle-card focus:outline-none">
          <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-ink/15 sm:hidden" />
          <div className="flex items-start justify-between gap-3 border-b border-hairline pb-3.5 sm:gap-4 sm:pb-4">
            <div className="min-w-0">
              <Dialog.Title className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-ink sm:text-base">
                <Share2 className="h-4 w-4 shrink-0 text-ink-secondary" strokeWidth={1.5} />
                <span className="truncate">Integrations &amp; Handoff</span>
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-ink-secondary">
                Send verified briefs and P0 questions to WhatsApp, Email, Slack, Discord, or custom webhooks.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close integrations"
                className="tactile-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-hairline/70 bg-subtle/80 text-ink-secondary hover:bg-subtle hover:text-ink"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </Dialog.Close>
          </div>

          {!brief ? (
            <div className="mt-5 rounded-xl border border-hairline bg-subtle p-4 text-xs text-ink-secondary">
              Audit a client message first to enable direct WhatsApp, Email, and Webhook handoffs.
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
                        onClick={() => {
                          setWebhookStatus(null);
                          setWebhookProvider(p);
                        }}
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
                    onChange={(e) =>
                      setWebhookOverrides((prev) => ({
                        ...prev,
                        [webhookProvider]: e.target.value,
                      }))
                    }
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
