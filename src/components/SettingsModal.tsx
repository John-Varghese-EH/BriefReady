"use client";

import * as Dialog from "@radix-ui/react-dialog";
import {
  Check,
  KeyRound,
  Plug,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import {
  type AppPreferences,
  type ByokSettings,
  DEFAULT_MODELS,
  type DefaultExportFormat,
  type ScopeProfile,
} from "@/domain/preferences";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { Checkbox } from "./liquikit/checkbox";
import { GlassSwitch } from "./liquikit/glass";

export type SettingsTab = "general" | "ai" | "connectors" | "privacy";

interface SettingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: SettingsTab;
  preferences: AppPreferences;
  onSavePreferences: (next: AppPreferences) => void;
  byokSettings: ByokSettings;
  onSaveByok: (next: ByokSettings) => void;
  savedDraftsCount: number;
  onClearDrafts: () => void;
}

const NAV_ITEMS: Array<{
  id: SettingsTab;
  label: string;
  Icon: typeof SlidersHorizontal;
}> = [
  { id: "general", label: "General & Options", Icon: SlidersHorizontal },
  { id: "ai", label: "AI & BYOK Keys", Icon: KeyRound },
  { id: "connectors", label: "Connectors & Hooks", Icon: Plug },
  { id: "privacy", label: "Privacy & Data", Icon: ShieldCheck },
];

export function SettingsModal({
  open,
  onOpenChange,
  initialTab = "general",
  preferences,
  onSavePreferences,
  byokSettings,
  onSaveByok,
  savedDraftsCount,
  onClearDrafts,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [draftPrefs, setDraftPrefs] = useState<AppPreferences>(preferences);
  const [draftByok, setDraftByok] = useState<ByokSettings>(byokSettings);
  const [testingKey, setTestingKey] = useState(false);
  const [keyTestResult, setKeyTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setTab(initialTab);
      setDraftPrefs(preferences);
      setDraftByok(byokSettings);
      setKeyTestResult(null);
    }
    onOpenChange(nextOpen);
  };

  const handleTestKey = async () => {
    if (draftByok.mode === "demo" || !draftByok.apiKey.trim()) return;
    setTestingKey(true);
    setKeyTestResult(null);
    try {
      const res = await fetch("/api/test-key", {
        method: "POST",
        headers: {
          "x-byok-provider": draftByok.mode,
          "x-byok-key": draftByok.apiKey.trim(),
          "x-byok-model": draftByok.model,
        },
      });
      const data = (await res.json()) as { ok: boolean; message: string };
      setKeyTestResult(data);
    } catch {
      setKeyTestResult({ ok: false, message: "Network error testing key." });
    } finally {
      setTestingKey(false);
    }
  };

  const handleSaveAll = () => {
    onSavePreferences(draftPrefs);
    onSaveByok(draftByok);
    onOpenChange(false);
  };

  const connectedCount = [
    draftPrefs.slackWebhookUrl,
    draftPrefs.discordWebhookUrl,
    draftPrefs.customWebhookUrl,
  ].filter((u) => u.trim().length > 0).length;

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[88vh] w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-hairline bg-surface text-ink squircle-card focus:outline-none">
          <div className="flex items-center justify-between border-b border-hairline bg-subtle/60 px-5 py-3.5">
            <div>
              <Dialog.Title className="text-sm font-semibold text-ink">
                BriefReady Settings &amp; Connectors
              </Dialog.Title>
              <Dialog.Description className="text-[11px] text-ink-secondary">
                Configure workspace defaults, AI providers, and outbound app connectors.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close settings"
                className="tactile-btn rounded-lg p-1.5 text-ink-secondary hover:bg-subtle hover:text-ink"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </Dialog.Close>
          </div>

          <div className="flex min-h-[380px] flex-1 flex-col overflow-hidden md:flex-row">
            {/* macOS-style Settings Sidebar */}
            <nav
              aria-label="Settings sections"
              className="flex gap-1 overflow-x-auto border-b border-hairline bg-subtle/40 p-2.5 md:w-52 md:shrink-0 md:flex-col md:border-b-0 md:border-r"
            >
              {NAV_ITEMS.map(({ id, label, Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`tactile-btn flex shrink-0 items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium ${
                      active
                        ? "bg-accent text-accent-ink"
                        : "text-ink-secondary hover:bg-subtle hover:text-ink"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>{label}</span>
                    </span>
                    {id === "connectors" && connectedCount > 0 && (
                      <span className="rounded bg-surface/20 px-1.5 py-0.5 font-mono text-[10px]">
                        {connectedCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Content Area */}
            <div className="flex-1 overflow-y-auto p-5">
              {tab === "general" && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Appearance
                    </h3>
                    <div className="mt-2.5 flex items-center justify-between rounded-xl border border-hairline bg-subtle/40 p-3.5">
                      <div>
                        <div className="text-xs font-medium text-ink">
                          Theme Mode
                        </div>
                        <div className="text-[11px] text-ink-secondary">
                          Follow OS preference or lock Light / Obsidian Dark.
                        </div>
                      </div>
                      <ThemeSwitcher />
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Workspace Defaults
                    </h3>
                    <div className="mt-2.5 space-y-2.5">
                      <div className="flex items-center justify-between rounded-xl border border-hairline bg-subtle/40 p-3.5">
                        <div>
                          <div className="text-xs font-medium text-ink">
                            Default PII Masking
                          </div>
                          <div className="text-[11px] text-ink-secondary">
                            Mask emails, phone numbers, and URLs locally before API calls.
                          </div>
                        </div>
                        <GlassSwitch
                          checked={draftPrefs.defaultPiiMasking}
                          onCheckedChange={(v) =>
                            setDraftPrefs({ ...draftPrefs, defaultPiiMasking: v })
                          }
                          width={56}
                          height={24}
                        />
                      </div>

                      <div className="flex items-center justify-between rounded-xl border border-hairline bg-subtle/40 p-3.5">
                        <div>
                          <div className="text-xs font-medium text-ink">
                            Auto-Save Drafts Locally
                          </div>
                          <div className="text-[11px] text-ink-secondary">
                            Keep your last 8 audited briefs in browser localStorage.
                          </div>
                        </div>
                        <GlassSwitch
                          checked={draftPrefs.autoSaveDrafts}
                          onCheckedChange={(v) =>
                            setDraftPrefs({ ...draftPrefs, autoSaveDrafts: v })
                          }
                          width={56}
                          height={24}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-4 rounded-xl border border-hairline bg-subtle/40 p-3.5">
                        <div>
                          <div className="text-xs font-medium text-ink">
                            Primary Export Format
                          </div>
                          <div className="text-[11px] text-ink-secondary">
                            Default handoff target for client questions.
                          </div>
                        </div>
                        <select
                          value={draftPrefs.defaultExportFormat}
                          onChange={(e) =>
                            setDraftPrefs({
                              ...draftPrefs,
                              defaultExportFormat: e.target
                                .value as DefaultExportFormat,
                            })
                          }
                          className="rounded-lg border border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                        >
                          <option value="whatsapp">WhatsApp</option>
                          <option value="email">Email</option>
                          <option value="markdown">Markdown</option>
                          <option value="jira">Jira / Linear</option>
                        </select>
                      </div>

                      <div className="flex items-center justify-between gap-4 rounded-xl border border-hairline bg-subtle/40 p-3.5">
                        <div>
                          <div className="text-xs font-medium text-ink">
                            Studio Scope Profile
                          </div>
                          <div className="text-[11px] text-ink-secondary">
                            Tailors audit focus for your primary service line.
                          </div>
                        </div>
                        <select
                          value={draftPrefs.scopeProfile}
                          onChange={(e) =>
                            setDraftPrefs({
                              ...draftPrefs,
                              scopeProfile: e.target.value as ScopeProfile,
                            })
                          }
                          className="rounded-lg border border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                        >
                          <option value="general">General Studio</option>
                          <option value="web_saas">Web &amp; SaaS</option>
                          <option value="mobile_app">Mobile App</option>
                          <option value="ecommerce">E-Commerce</option>
                          <option value="brand_design">Brand &amp; UI/UX</option>
                        </select>
                      </div>

                      <div className="rounded-xl border border-hairline bg-subtle/40 p-3.5">
                        <label className="block text-xs font-medium text-ink">
                          Custom Red-Flag Watchlist (comma-separated)
                        </label>
                        <p className="mt-0.5 text-[11px] text-ink-secondary">
                          Any matching phrase in a client message is automatically flagged in the X-Ray Lens.
                        </p>
                        <input
                          type="text"
                          value={draftPrefs.customRiskTerms.join(", ")}
                          onChange={(e) =>
                            setDraftPrefs({
                              ...draftPrefs,
                              customRiskTerms: e.target.value
                                .split(",")
                                .map((t) => t.trim())
                                .filter(Boolean),
                            })
                          }
                          placeholder="equity only, exposure, free sample, quick fix"
                          className="mt-2 w-full rounded-lg border border-strong bg-surface px-3 py-1.5 font-mono text-xs text-ink"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {tab === "ai" && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-ink-secondary">
                      Execution Provider
                    </label>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(
                        [
                          { id: "demo", label: "Free Demo" },
                          { id: "gemini", label: "My Gemini Key" },
                          { id: "groq", label: "My Groq Key" },
                          { id: "openrouter", label: "OpenRouter" },
                        ] as const
                      ).map((item) => {
                        const active = draftByok.mode === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setKeyTestResult(null);
                              if (item.id === "demo") {
                                setDraftByok({
                                  ...draftByok,
                                  mode: "demo",
                                  model: "gemini-3.5-flash-lite",
                                });
                              } else {
                                const models = DEFAULT_MODELS[item.id];
                                setDraftByok({
                                  ...draftByok,
                                  mode: item.id,
                                  model: models[0],
                                });
                              }
                            }}
                            className={`tactile-btn rounded-lg border px-2.5 py-2 text-xs font-medium ${
                              active
                                ? "border-accent bg-accent text-accent-ink"
                                : "border-hairline bg-subtle text-ink hover:border-strong"
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {draftByok.mode === "demo" ? (
                    <div className="rounded-xl border border-hairline bg-subtle/50 p-3.5 text-xs leading-relaxed text-ink-secondary">
                      Uses the built-in server quota (
                      <code className="font-mono text-ink">
                        gemini-3.5-flash-lite
                      </code>
                      ) when configured, with automatic fallback to the Deterministic Engine.
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-ink-secondary">
                          Model
                        </label>
                        {draftByok.mode === "openrouter" ? (
                          <input
                            type="text"
                            value={draftByok.model}
                            onChange={(e) =>
                              setDraftByok({ ...draftByok, model: e.target.value })
                            }
                            className="mt-1.5 w-full rounded-lg border border-strong bg-canvas px-3 py-2 font-mono text-xs text-ink"
                          />
                        ) : (
                          <select
                            value={draftByok.model}
                            onChange={(e) =>
                              setDraftByok({ ...draftByok, model: e.target.value })
                            }
                            className="mt-1.5 w-full rounded-lg border border-strong bg-canvas px-3 py-2 font-mono text-xs text-ink"
                          >
                            {DEFAULT_MODELS[draftByok.mode].map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-ink-secondary">
                          API Key
                        </label>
                        <div className="mt-1.5 flex gap-2">
                          <input
                            type="password"
                            autoComplete="off"
                            value={draftByok.apiKey}
                            onChange={(e) =>
                              setDraftByok({ ...draftByok, apiKey: e.target.value })
                            }
                            placeholder="Paste provider API key"
                            className="flex-1 rounded-lg border border-strong bg-canvas px-3 py-2 font-mono text-xs text-ink"
                          />
                          <button
                            type="button"
                            onClick={handleTestKey}
                            disabled={testingKey || !draftByok.apiKey.trim()}
                            className="tactile-btn rounded-lg border border-strong bg-subtle px-3 py-2 text-xs font-medium text-ink hover:border-ink-muted disabled:opacity-50"
                          >
                            {testingKey ? "Testing..." : "Test Key"}
                          </button>
                        </div>
                        {keyTestResult && (
                          <p
                            className={`mt-2 text-xs ${
                              keyTestResult.ok
                                ? "text-[var(--ev-confirmed-ink)]"
                                : "text-[var(--ev-missing-ink)]"
                            }`}
                          >
                            {keyTestResult.message}
                          </p>
                        )}
                      </div>

                      <Checkbox
                        checked={draftByok.persistInBrowser}
                        onCheckedChange={(checked) =>
                          setDraftByok({
                            ...draftByok,
                            persistInBrowser: Boolean(checked),
                          })
                        }
                      >
                        <span className="text-xs text-ink-secondary">
                          Remember key in browser localStorage
                        </span>
                      </Checkbox>
                    </>
                  )}
                </div>
              )}

              {tab === "connectors" && (
                <div className="space-y-4">
                  <p className="text-xs text-ink-secondary">
                    Pre-configure your outbound channels. Webhook URLs are saved locally in your browser and dispatched over HTTPS only when you click Send.
                  </p>

                  <div className="rounded-xl border border-hairline bg-subtle/40 p-3.5">
                    <label className="block text-xs font-semibold text-ink">
                      WhatsApp Default Country Code
                    </label>
                    <input
                      type="text"
                      value={draftPrefs.defaultCountryCode}
                      onChange={(e) =>
                        setDraftPrefs({
                          ...draftPrefs,
                          defaultCountryCode: e.target.value.replace(/\D/g, ""),
                        })
                      }
                      placeholder="91"
                      className="mt-1.5 w-28 rounded-lg border border-strong bg-surface px-3 py-1.5 font-mono text-xs text-ink"
                    />
                  </div>

                  <div className="rounded-xl border border-hairline bg-subtle/40 p-3.5">
                    <label className="block text-xs font-semibold text-ink">
                      Slack Incoming Webhook URL
                    </label>
                    <input
                      type="url"
                      value={draftPrefs.slackWebhookUrl}
                      onChange={(e) =>
                        setDraftPrefs({
                          ...draftPrefs,
                          slackWebhookUrl: e.target.value,
                        })
                      }
                      placeholder="https://hooks.slack.com/services/..."
                      className="mt-1.5 w-full rounded-lg border border-strong bg-surface px-3 py-1.5 font-mono text-xs text-ink"
                    />
                  </div>

                  <div className="rounded-xl border border-hairline bg-subtle/40 p-3.5">
                    <label className="block text-xs font-semibold text-ink">
                      Discord Webhook URL
                    </label>
                    <input
                      type="url"
                      value={draftPrefs.discordWebhookUrl}
                      onChange={(e) =>
                        setDraftPrefs({
                          ...draftPrefs,
                          discordWebhookUrl: e.target.value,
                        })
                      }
                      placeholder="https://discord.com/api/webhooks/..."
                      className="mt-1.5 w-full rounded-lg border border-strong bg-surface px-3 py-1.5 font-mono text-xs text-ink"
                    />
                  </div>

                  <div className="rounded-xl border border-hairline bg-subtle/40 p-3.5">
                    <label className="block text-xs font-semibold text-ink">
                      Custom JSON Webhook (Zapier / Make / n8n)
                    </label>
                    <input
                      type="url"
                      value={draftPrefs.customWebhookUrl}
                      onChange={(e) =>
                        setDraftPrefs({
                          ...draftPrefs,
                          customWebhookUrl: e.target.value,
                        })
                      }
                      placeholder="https://hooks.zapier.com/..."
                      className="mt-1.5 w-full rounded-lg border border-strong bg-surface px-3 py-1.5 font-mono text-xs text-ink"
                    />
                  </div>
                </div>
              )}

              {tab === "privacy" && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] p-4 text-xs text-[var(--ev-confirmed-ink)]">
                    <strong>Zero Server-Side Retention:</strong> Client messages, `.zip` archives, and BYOK API keys are never logged or stored in any database.
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-hairline bg-subtle/40 p-4">
                    <div>
                      <div className="text-xs font-semibold text-ink">
                        Saved Browser Drafts ({savedDraftsCount})
                      </div>
                      <div className="text-[11px] text-ink-secondary">
                        Clear all locally cached briefs from this browser.
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={savedDraftsCount === 0}
                      onClick={onClearDrafts}
                      className="tactile-btn inline-flex items-center gap-1.5 rounded-lg border border-[var(--ev-missing-border)] bg-[var(--ev-missing-bg)] px-3 py-1.5 text-xs font-medium text-[var(--ev-missing-ink)] disabled:opacity-45"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Clear Drafts
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-hairline bg-subtle/40 px-5 py-3.5">
            <span className="font-mono text-[11px] text-ink-muted">
              Shortcut: ⌘,
            </span>
            <div className="flex gap-2">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="tactile-btn rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary hover:bg-subtle"
                >
                  Cancel
                </button>
              </Dialog.Close>
              <button
                type="button"
                onClick={handleSaveAll}
                className="tactile-btn inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-accent-ink hover:opacity-90"
              >
                <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
                Save Changes
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
