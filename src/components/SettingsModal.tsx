"use client";

import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertTriangle,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Plug,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  type AppPreferences,
  type ByokMode,
  type ByokSettings,
  DEFAULT_MODELS,
  type DefaultExportFormat,
  type ModelOption,
  type ScopeProfile,
  THINKING_LEVELS,
  THINKING_LEVEL_LABELS,
  type ThinkingLevel,
  supportsStrictJsonSchema,
  supportsThinkingLevel,
} from "@/domain/preferences";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { Checkbox } from "./checkbox";
import { GlassScope } from "./glass";
import { Switch } from "./switch";

export type SettingsTab = "general" | "ai" | "connectors" | "privacy";

interface SettingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: SettingsTab;
  preferences: AppPreferences;
  onSavePreferences: (next: AppPreferences) => void;
  byokSettings: ByokSettings;
  onSaveByok: (next: ByokSettings) => void;
  byokWarning?: string | null;
  onDismissByokWarning?: () => void;
  savedDraftsCount: number;
  onClearDrafts: () => Promise<void> | void;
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
  byokWarning,
  onDismissByokWarning,
  savedDraftsCount,
  onClearDrafts,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [draftPrefs, setDraftPrefs] = useState<AppPreferences>(preferences);
  const [customTermsInput, setCustomTermsInput] = useState(
    preferences.customRiskTerms.join(", ")
  );
  const [draftByok, setDraftByok] = useState<ByokSettings>(byokSettings);
  const [providerKeys, setProviderKeys] = useState<
    Record<"gemini" | "adaption" | "groq" | "openrouter" | "openai", string>
  >(() => ({
    gemini: byokSettings.mode === "gemini" ? byokSettings.apiKey : "",
    adaption: byokSettings.mode === "adaption" ? byokSettings.apiKey : "",
    groq: byokSettings.mode === "groq" ? byokSettings.apiKey : "",
    openrouter: byokSettings.mode === "openrouter" ? byokSettings.apiKey : "",
    openai: byokSettings.mode === "openai" ? byokSettings.apiKey : "",
  }));
  const [showApiKey, setShowApiKey] = useState(false);
  const [customStackOpen, setCustomStackOpen] = useState(
    byokSettings.mode === "adaption" && byokSettings.model.startsWith("stack:")
  );
  const [stackSlugInput, setStackSlugInput] = useState(
    byokSettings.mode === "adaption" && byokSettings.model.startsWith("stack:")
      ? byokSettings.model
      : ""
  );
  const [modelCatalog, setModelCatalog] = useState<
    Partial<Record<Exclude<ByokMode, "demo">, ModelOption[]>>
  >({});
  const [discoveringModels, setDiscoveringModels] = useState(false);
  const [modelDiscoveryError, setModelDiscoveryError] = useState<string | null>(
    null
  );
  const [testingKey, setTestingKey] = useState(false);
  const [keyTestResult, setKeyTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [clearingDrafts, setClearingDrafts] = useState(false);
  const [clearDraftsError, setClearDraftsError] = useState<string | null>(null);
  const keyTestGenRef = useRef(0);
  const keyTestAbortRef = useRef<AbortController | null>(null);

  const invalidateKeyTest = () => {
    keyTestGenRef.current += 1;
    if (keyTestAbortRef.current) {
      keyTestAbortRef.current.abort();
      keyTestAbortRef.current = null;
    }
    setTestingKey(false);
    setKeyTestResult(null);
  };

  useEffect(() => {
    return () => {
      keyTestGenRef.current += 1;
      keyTestAbortRef.current?.abort();
      keyTestAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (draftByok.mode === "demo") return;
    const mode = draftByok.mode;
    const apiKey = draftByok.apiKey.trim();
    if (apiKey.length < 16 || modelCatalog[mode]) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setDiscoveringModels(true);
      setModelDiscoveryError(null);
      try {
        const res = await fetch("/api/models", {
          method: "POST",
          signal: controller.signal,
          headers: { "x-byok-provider": mode, "x-byok-key": apiKey },
        });
        const data = (await res.json()) as {
          models?: ModelOption[];
          error?: string;
        };
        if (controller.signal.aborted) return;
        if (!res.ok) {
          throw new Error(data.error || "Model discovery failed.");
        }
        if (Array.isArray(data.models) && data.models.length > 0) {
          setModelCatalog((prev) => ({ ...prev, [mode]: data.models }));
        } else {
          setModelDiscoveryError("This key has no compatible chat models.");
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setModelDiscoveryError(
          err instanceof Error ? err.message : "Model discovery failed."
        );
      } finally {
        if (!controller.signal.aborted) setDiscoveringModels(false);
      }
    }, 800);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [draftByok.mode, draftByok.apiKey, modelCatalog]);

  const refreshModels = () => {
    if (draftByok.mode === "demo") return;
    const mode = draftByok.mode;
    setModelCatalog((prev) => {
      const next = { ...prev };
      delete next[mode];
      return next;
    });
    setModelDiscoveryError(null);
  };

  const handleTestKey = async () => {
    if (draftByok.mode === "demo" || !draftByok.apiKey.trim()) return;
    keyTestAbortRef.current?.abort();
    const controller = new AbortController();
    keyTestAbortRef.current = controller;
    const generation = ++keyTestGenRef.current;

    setTestingKey(true);
    setKeyTestResult(null);
    const activeModel =
      draftByok.model.trim().slice(0, 128) || DEFAULT_MODELS[draftByok.mode][0];
    try {
      const res = await fetch("/api/test-key", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "x-byok-provider": draftByok.mode,
          "x-byok-key": draftByok.apiKey.trim(),
          "x-byok-model": activeModel,
        },
      });
      const data = (await res.json()) as { ok: boolean; message: string };
      if (generation !== keyTestGenRef.current) return;
      setKeyTestResult(data);
    } catch {
      if (controller.signal.aborted || generation !== keyTestGenRef.current) {
        return;
      }
      setKeyTestResult({ ok: false, message: "Network error testing key." });
    } finally {
      if (generation === keyTestGenRef.current) {
        setTestingKey(false);
      }
    }
  };

  const handleClearDraftsClick = async () => {
    setClearingDrafts(true);
    setClearDraftsError(null);
    try {
      await onClearDrafts();
    } catch {
      setClearDraftsError(
        "Could not clear browser drafts. Check your browser storage permissions."
      );
    } finally {
      setClearingDrafts(false);
    }
  };

  const handleSaveAll = () => {
    const parsedTerms = customTermsInput
      .split(",")
      .map((t) => t.trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, 50);
    const normalizedModel =
      draftByok.mode === "demo"
        ? "gemini-4-hydrogen"
        : draftByok.model.trim().slice(0, 128) || DEFAULT_MODELS[draftByok.mode][0];
    onSavePreferences({ ...draftPrefs, customRiskTerms: parsedTerms });
    onSaveByok({
      ...draftByok,
      apiKey: draftByok.mode === "demo" ? "" : draftByok.apiKey.trim(),
      model: normalizedModel,
    });
    onOpenChange(false);
  };

  const connectedCount = [
    draftPrefs.slackWebhookUrl,
    draftPrefs.discordWebhookUrl,
    draftPrefs.customWebhookUrl,
  ].filter((u) => u.trim().length > 0).length;

  const discoveredForMode =
    draftByok.mode === "demo" ? undefined : modelCatalog[draftByok.mode];
  const fallbackModels =
    draftByok.mode === "demo" ? [] : DEFAULT_MODELS[draftByok.mode];
  const modelIds = Array.from(
    new Set([
      ...(discoveredForMode?.map((model) => model.id) ?? []),
      ...fallbackModels,
    ])
  );
  const activeModelMeta =
    draftByok.mode === "demo"
      ? undefined
      : discoveredForMode?.find((m) => m.id === draftByok.model);
  const stackSlugTrimmed = stackSlugInput.trim();
  const isStackSlugInvalid =
    draftByok.mode === "adaption" &&
    customStackOpen &&
    stackSlugTrimmed.length > 0 &&
    !/^stack:[a-zA-Z0-9._-]{1,64}$/.test(stackSlugTrimmed);

  const strictSchema = supportsStrictJsonSchema(
    draftByok.mode,
    draftByok.model
  );
  const thinkingSupported =
    draftByok.mode !== "demo" &&
    supportsThinkingLevel(draftByok.mode, draftByok.model);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          invalidateKeyTest();
        }
        onOpenChange(nextOpen);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/45 backdrop-blur-sm" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] border border-hairline/90 bg-surface/95 text-ink shadow-[0_-16px_50px_-12px_rgba(0,0,0,0.28)] backdrop-blur-2xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:max-h-[86vh] sm:w-[calc(100%-2rem)] sm:max-w-3xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[24px] sm:shadow-[0_24px_70px_-16px_rgba(0,0,0,0.35)] squircle-card focus:outline-none">
          <GlassScope className="flex min-h-0 flex-1 flex-col">
          <div className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-ink/15 sm:hidden" />
          <div className="flex items-center justify-between gap-3 border-b border-hairline bg-subtle/50 px-4 py-3 sm:px-5 sm:py-3.5">
            <div className="min-w-0">
              <Dialog.Title className="truncate text-[15px] font-semibold tracking-tight text-ink sm:text-sm">
                Settings &amp; Connectors
              </Dialog.Title>
              <Dialog.Description className="text-[11px] leading-snug text-ink-secondary">
                Workspace defaults, AI providers, and outbound connectors.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close settings"
                className="tactile-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-hairline/70 bg-subtle/80 text-ink-secondary hover:bg-subtle hover:text-ink"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </Dialog.Close>
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:min-h-[420px] md:flex-row">
            {/* Clean 2x2 grid on mobile (zero offscreen clipping) / macOS sidebar on md+ */}
            <nav
              aria-label="Settings sections"
              className="grid shrink-0 grid-cols-2 gap-1.5 border-b border-hairline bg-subtle/35 px-3 py-2.5 md:flex md:w-52 md:flex-col md:gap-1 md:border-b-0 md:border-r md:p-2.5"
            >
              {NAV_ITEMS.map(({ id, label, Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`tactile-btn flex min-w-0 items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 text-left text-[11px] font-medium md:rounded-lg md:px-3 md:text-xs ${
                      active
                        ? "bg-accent text-accent-ink shadow-xs"
                        : "bg-surface/60 text-ink-secondary hover:bg-subtle hover:text-ink md:bg-transparent"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5 md:gap-2">
                      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                      <span className="truncate">{label}</span>
                    </span>
                    {id === "ai" && byokWarning && (
                      <span
                        aria-label="BYOK warning"
                        className="h-2 w-2 shrink-0 rounded-full bg-red-500"
                      />
                    )}
                    {id === "connectors" && connectedCount > 0 && (
                      <span className="rounded-full bg-surface/25 px-1.5 py-0.5 font-mono text-[10px]">
                        {connectedCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Content Area */}
            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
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
                        <Switch
                          checked={draftPrefs.defaultPiiMasking}
                          onCheckedChange={(v) =>
                            setDraftPrefs({ ...draftPrefs, defaultPiiMasking: v })
                          }
                          width={60}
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
                        <Switch
                          checked={draftPrefs.autoSaveDrafts}
                          onCheckedChange={(v) =>
                            setDraftPrefs({ ...draftPrefs, autoSaveDrafts: v })
                          }
                          width={60}
                          height={24}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-4 rounded-xl border border-hairline bg-subtle/40 p-3.5">
                        <div>
                          <label
                            htmlFor="settings-default-export-format"
                            className="text-xs font-medium text-ink"
                          >
                            Primary Export Format
                          </label>
                          <div className="text-[11px] text-ink-secondary">
                            Default handoff target for client questions.
                          </div>
                        </div>
                        <select
                          id="settings-default-export-format"
                          name="defaultExportFormat"
                          value={draftPrefs.defaultExportFormat}
                          onChange={(e) =>
                            setDraftPrefs({
                              ...draftPrefs,
                              defaultExportFormat: e.target
                                .value as DefaultExportFormat,
                            })
                          }
                          className="shrink-0 whitespace-nowrap rounded-lg border border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                        >
                          <option value="whatsapp">WhatsApp</option>
                          <option value="email">Email</option>
                          <option value="markdown">Markdown</option>
                          <option value="jira">Jira / Linear</option>
                        </select>
                      </div>

                      <div className="flex items-center justify-between gap-4 rounded-xl border border-hairline bg-subtle/40 p-3.5">
                        <div>
                          <label
                            htmlFor="settings-scope-profile"
                            className="text-xs font-medium text-ink"
                          >
                            Studio Scope Profile
                          </label>
                          <div className="text-[11px] text-ink-secondary">
                            Tailors audit focus for your primary service line.
                          </div>
                        </div>
                        <select
                          id="settings-scope-profile"
                          name="scopeProfile"
                          value={draftPrefs.scopeProfile}
                          onChange={(e) =>
                            setDraftPrefs({
                              ...draftPrefs,
                              scopeProfile: e.target.value as ScopeProfile,
                            })
                          }
                          className="shrink-0 whitespace-nowrap rounded-lg border border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                        >
                          <option value="general">General Studio</option>
                          <option value="web_saas">Web &amp; SaaS</option>
                          <option value="mobile_app">Mobile App</option>
                          <option value="ecommerce">E-Commerce</option>
                          <option value="brand_design">Brand &amp; UI/UX</option>
                        </select>
                      </div>

                      <div className="rounded-xl border border-hairline bg-subtle/40 p-3.5">
                        <label
                          htmlFor="settings-email-signature"
                          className="block text-xs font-medium text-ink"
                        >
                          Default Email Signature
                        </label>
                        <p className="mt-0.5 text-[11px] text-ink-secondary">
                          Appended to client clarification emails and mailto drafts.
                        </p>
                        <input
                          id="settings-email-signature"
                          type="text"
                          value={draftPrefs.emailSignature}
                          onChange={(e) =>
                            setDraftPrefs({
                              ...draftPrefs,
                              emailSignature: e.target.value,
                            })
                          }
                          placeholder="Best regards,"
                          className="mt-2 w-full rounded-lg border border-strong bg-surface px-3 py-1.5 text-xs text-ink"
                        />
                      </div>

                      <div className="rounded-xl border border-hairline bg-subtle/40 p-3.5">
                        <label
                          htmlFor="settings-custom-terms"
                          className="block text-xs font-medium text-ink"
                        >
                          Custom Red-Flag Watchlist (comma-separated)
                        </label>
                        <p className="mt-0.5 text-[11px] text-ink-secondary">
                          Any matching phrase in a client message is automatically flagged in the X-Ray Lens.
                        </p>
                        <input
                          id="settings-custom-terms"
                          type="text"
                          value={customTermsInput}
                          onChange={(e) => setCustomTermsInput(e.target.value)}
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
                  {byokWarning && (
                    <div
                      role="alert"
                      className="flex items-start justify-between gap-3 rounded-xl border border-[var(--ev-unclear-border)] bg-[var(--ev-unclear-bg)] p-3 text-xs text-[var(--ev-unclear-ink)]"
                    >
                      <div className="flex items-start gap-2">
                        <AlertTriangle
                          className="mt-0.5 h-4 w-4 shrink-0"
                          strokeWidth={1.5}
                        />
                        <div className="space-y-0.5">
                          <div className="font-semibold">
                            BYOK Fallback Active
                          </div>
                          <p className="leading-relaxed opacity-90">
                            {byokWarning}
                          </p>
                        </div>
                      </div>
                      {onDismissByokWarning && (
                        <button
                          type="button"
                          onClick={onDismissByokWarning}
                          className="shrink-0 rounded-md px-2 py-1 text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/10"
                        >
                          Dismiss
                        </button>
                      )}
                    </div>
                  )}
                  <div>
                    <span className="block text-xs font-medium text-ink-secondary">
                      Execution Provider
                    </span>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {(
                        [
                          { id: "demo", label: "Free Trial" },
                          { id: "gemini", label: "Gemini" },
                          { id: "adaption", label: "Adaption AI" },
                          { id: "groq", label: "Groq" },
                          { id: "openrouter", label: "OpenRouter" },
                          { id: "openai", label: "OpenAI" },
                        ] as const
                      ).map((item) => {
                        const active = draftByok.mode === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              invalidateKeyTest();
                              setModelDiscoveryError(null);
                              if (item.id === "demo") {
                                setDraftByok({
                                  ...draftByok,
                                  mode: "demo",
                                  apiKey: "",
                                  model: "gemini-4-hydrogen",
                                });
                              } else {
                                const models = DEFAULT_MODELS[item.id];
                                setDraftByok({
                                  ...draftByok,
                                  mode: item.id,
                                  // Never carry an API key from another provider across tabs
                                  apiKey: providerKeys[item.id],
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
                        gemini-4-hydrogen
                      </code>
                      ) via the Gemini Interactions API when configured, with automatic fallback to the Deterministic Engine.
                    </div>
                  ) : (
                    <>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="byok-model-select"
                            className="block text-xs font-medium text-ink-secondary"
                          >
                            Model
                          </label>
                          <button
                            type="button"
                            onClick={refreshModels}
                            disabled={discoveringModels || !draftByok.apiKey.trim()}
                            className="flex items-center gap-1 text-[11px] font-medium text-ink-secondary hover:text-ink disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${discoveringModels ? "animate-spin" : ""}`}
                              strokeWidth={1.5}
                            />
                            {discoveringModels ? "Checking key" : "Refresh list"}
                          </button>
                        </div>
                        <select
                          id="byok-model-select"
                          name="byokModel"
                          aria-label="Select AI model"
                          value={
                            modelIds.includes(draftByok.model)
                              ? draftByok.model
                              : "__custom__"
                          }
                          onChange={(e) => {
                            invalidateKeyTest();
                            const nextVal = e.target.value;
                            if (nextVal === "__custom__") return;
                            setDraftByok({ ...draftByok, model: nextVal });
                          }}
                          className="mt-1.5 w-full rounded-lg border border-strong bg-canvas px-3 py-2 font-mono text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          {modelIds.map((id) => (
                            <option key={id} value={id}>
                              {discoveredForMode?.find((m) => m.id === id)?.label ?? id}
                            </option>
                          ))}
                          {!modelIds.includes(draftByok.model) && (
                            <option value="__custom__">
                              {draftByok.model || "Custom model..."}
                            </option>
                          )}
                        </select>
                        <input
                          id="byok-model-custom"
                          name="byokModelCustom"
                          type="text"
                          aria-label="Custom model ID"
                          value={draftByok.model}
                          onChange={(e) => {
                            invalidateKeyTest();
                            setDraftByok({ ...draftByok, model: e.target.value });
                          }}
                          placeholder="Or enter a custom model ID"
                          className="mt-1.5 w-full rounded-lg border border-hairline bg-subtle/60 px-3 py-1.5 font-mono text-[11px] text-ink-secondary focus:border-strong focus:bg-canvas focus:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        />
                        {modelDiscoveryError ? (
                          <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-[var(--ev-missing-ink)]">
                            <AlertTriangle
                              className="mt-0.5 h-3 w-3 shrink-0"
                              strokeWidth={1.5}
                            />
                            {modelDiscoveryError}
                          </p>
                        ) : (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 rounded-md border border-hairline bg-subtle/60 px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary">
                              <Check
                                className="h-2.5 w-2.5 shrink-0 text-[var(--ev-confirmed-ink)]"
                                strokeWidth={2}
                              />
                              {strictSchema
                                ? "Strict JSON"
                                : "JSON + Verifier"}
                            </span>
                            {draftByok.mode === "adaption" && (
                              <>
                                {(activeModelMeta?.supportsVision ??
                                  draftByok.model !==
                                    "nemotron-SEA-LION-v4.8-120b-a12b") &&
                                  !draftByok.model.startsWith("stack:") && (
                                    <span className="rounded-md border border-hairline bg-subtle/60 px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary">
                                      Vision
                                    </span>
                                  )}
                                {(activeModelMeta?.contextWindow ||
                                  (draftByok.model === "qwen4-35b-a3b"
                                    ? "1M Context"
                                    : draftByok.model.startsWith("gemma-4-")
                                      ? "256K Context"
                                      : undefined)) && (
                                  <span className="rounded-md border border-hairline bg-subtle/60 px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary">
                                    {activeModelMeta?.contextWindow ??
                                      (draftByok.model === "qwen4-35b-a3b"
                                        ? "1M Context"
                                        : "256K Context")}
                                  </span>
                                )}
                                <span className="rounded-md border border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ev-confirmed-ink)]">
                                  Stateless / Zero Retention
                                </span>
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      {draftByok.mode === "adaption" && (
                        <div className="rounded-xl border border-hairline bg-subtle/35 px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => setCustomStackOpen((v) => !v)}
                            className="text-[11px] font-medium text-ink-secondary underline-offset-2 hover:text-ink hover:underline"
                          >
                            {customStackOpen
                              ? "Hide custom Inference Stack"
                              : "Use custom Inference Stack (stack:<slug>)"}
                          </button>
                          {customStackOpen && (
                            <div className="mt-2 space-y-1.5">
                              <input
                                type="text"
                                aria-label="Custom Adaption Inference Stack slug"
                                value={stackSlugInput}
                                onChange={(e) => {
                                  const nextSlug = e.target.value;
                                  setStackSlugInput(nextSlug);
                                  if (nextSlug.trim()) {
                                    setDraftByok({
                                      ...draftByok,
                                      model: nextSlug.trim(),
                                    });
                                  }
                                }}
                                placeholder="stack:my-scope-auditor"
                                className="w-full rounded-lg border border-strong bg-canvas px-3 py-1.5 font-mono text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                              />
                              {isStackSlugInvalid ? (
                                <p className="text-[11px] text-[var(--ev-missing-ink)]">
                                  Must match stack:&lt;slug&gt; (letters, numbers, dots, underscores, hyphens).
                                </p>
                              ) : (
                                <p className="text-[11px] text-ink-secondary">
                                  Routed to /responses with store: false and agentic_memory: false for client privacy.
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {thinkingSupported && (
                        <div>
                          <span className="block text-xs font-medium text-ink-secondary">
                            Thinking Effort
                          </span>
                          <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                            {THINKING_LEVELS.map((level) => (
                              <button
                                key={level}
                                type="button"
                                onClick={() =>
                                  setDraftByok({
                                    ...draftByok,
                                    thinkingLevel: level as ThinkingLevel,
                                  })
                                }
                                aria-pressed={draftByok.thinkingLevel === level}
                                className={`tactile-btn rounded-lg border px-2 py-1.5 text-xs font-medium ${
                                  draftByok.thinkingLevel === level
                                    ? "border-accent bg-accent text-accent-ink"
                                    : "border-hairline bg-subtle text-ink hover:border-strong"
                                }`}
                              >
                                {THINKING_LEVEL_LABELS[level]}
                              </button>
                            ))}
                          </div>
                          <p className="mt-1.5 text-[11px] text-ink-secondary">
                            Higher effort gives a deeper audit and takes longer.
                          </p>
                        </div>
                      )}

                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="byok-api-key"
                            className="block text-xs font-medium text-ink-secondary"
                          >
                            API Key
                          </label>
                          {draftByok.mode === "gemini" && (
                            <a
                              href="https://aistudio.google.com/apikey"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] font-medium text-ink-secondary underline hover:text-ink"
                            >
                              Get a Gemini API key
                            </a>
                          )}
                        </div>
                        <div className="mt-1.5 flex gap-2">
                          <div className="relative flex-1">
                            <input
                              id="byok-api-key"
                              name="byokApiKey"
                              type={showApiKey ? "text" : "password"}
                              autoComplete="off"
                              value={draftByok.apiKey}
                              onChange={(e) => {
                                invalidateKeyTest();
                                const nextKey = e.target.value;
                                if (draftByok.mode !== "demo") {
                                  const mode = draftByok.mode;
                                  setProviderKeys((prev) => ({
                                    ...prev,
                                    [mode]: nextKey,
                                  }));
                                }
                                setDraftByok({ ...draftByok, apiKey: nextKey });
                              }}
                              placeholder={
                                draftByok.mode === "adaption"
                                  ? "pt_live_..."
                                  : "Paste provider API key"
                              }
                              className="w-full rounded-lg border border-strong bg-canvas py-2 pl-3 pr-9 font-mono text-xs text-ink"
                            />
                            <button
                              type="button"
                              aria-label={showApiKey ? "Hide API key" : "Show API key"}
                              onClick={() => setShowApiKey((v) => !v)}
                              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-muted hover:text-ink"
                            >
                              {showApiKey ? (
                                <EyeOff className="h-3.5 w-3.5" strokeWidth={1.5} />
                              ) : (
                                <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />
                              )}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={
                              draftByok.mode === "adaption"
                                ? () => {
                                    refreshModels();
                                    void handleTestKey();
                                  }
                                : handleTestKey
                            }
                            disabled={testingKey || !draftByok.apiKey.trim()}
                            className="tactile-btn shrink-0 rounded-lg border border-strong bg-subtle px-3 py-2 text-xs font-medium text-ink hover:border-ink-muted disabled:opacity-50"
                          >
                            {testingKey
                              ? "Testing..."
                              : draftByok.mode === "adaption"
                                ? "Verify & Load Models"
                                : "Test Key"}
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
                    <label
                      htmlFor="settings-whatsapp-country-code"
                      className="block text-xs font-semibold text-ink"
                    >
                      WhatsApp Default Country Code
                    </label>
                    <input
                      id="settings-whatsapp-country-code"
                      name="defaultCountryCode"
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
                    <label
                      htmlFor="settings-slack-webhook"
                      className="block text-xs font-semibold text-ink"
                    >
                      Slack Incoming Webhook URL
                    </label>
                    <input
                      id="settings-slack-webhook"
                      name="slackWebhookUrl"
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
                    <label
                      htmlFor="settings-discord-webhook"
                      className="block text-xs font-semibold text-ink"
                    >
                      Discord Webhook URL
                    </label>
                    <input
                      id="settings-discord-webhook"
                      name="discordWebhookUrl"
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
                    <label
                      htmlFor="settings-custom-webhook"
                      className="block text-xs font-semibold text-ink"
                    >
                      Custom JSON Webhook (Zapier / Make / n8n)
                    </label>
                    <input
                      id="settings-custom-webhook"
                      name="customWebhookUrl"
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
                    <strong>Zero Server-Side Retention:</strong> Client messages,{" "}
                    <code className="font-mono">.zip</code> archives, and BYOK API keys are never logged or stored in any database.
                  </div>

                  <div className="rounded-xl border border-hairline bg-subtle/40 p-4">
                    <div className="flex items-center justify-between gap-3">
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
                        disabled={savedDraftsCount === 0 || clearingDrafts}
                        onClick={handleClearDraftsClick}
                        className="tactile-btn inline-flex items-center gap-1.5 rounded-lg border border-[var(--ev-missing-border)] bg-[var(--ev-missing-bg)] px-3 py-1.5 text-xs font-medium text-[var(--ev-missing-ink)] disabled:opacity-45"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                        {clearingDrafts ? "Clearing..." : "Clear Drafts"}
                      </button>
                    </div>
                    {clearDraftsError && (
                      <p className="mt-2 text-xs text-[var(--ev-missing-ink)]">
                        {clearDraftsError}
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-hairline bg-subtle/40 p-4">
                    <div className="text-xs font-semibold text-ink">
                      Legal &amp; Compliance Documents
                    </div>
                    <p className="mt-1 text-[11px] text-ink-secondary">
                      Review how BriefReady handles local storage, zero-retention processing, and AI disclaimers.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2 text-xs">
                      <Link
                        href="/privacy"
                        className="rounded-lg border border-hairline bg-surface px-2.5 py-1 font-medium text-ink hover:border-strong"
                      >
                        Privacy Policy
                      </Link>
                      <Link
                        href="/terms"
                        className="rounded-lg border border-hairline bg-surface px-2.5 py-1 font-medium text-ink hover:border-strong"
                      >
                        Terms of Service
                      </Link>
                      <Link
                        href="/cookies"
                        className="rounded-lg border border-hairline bg-surface px-2.5 py-1 font-medium text-ink hover:border-strong"
                      >
                        Cookie &amp; Storage Policy
                      </Link>
                      <Link
                        href="/disclaimer"
                        className="rounded-lg border border-hairline bg-surface px-2.5 py-1 font-medium text-ink hover:border-strong"
                      >
                        AI &amp; Quote Disclaimer
                      </Link>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-hairline bg-subtle/50 px-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3 sm:px-5 sm:py-3.5">
            <span className="hidden font-mono text-[11px] text-ink-muted sm:inline">
              Shortcut: ⌘,
            </span>
            <div className="flex w-full gap-2 sm:w-auto">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="tactile-btn inline-flex h-10 flex-1 items-center justify-center rounded-xl border border-hairline bg-surface px-3.5 text-xs font-medium text-ink-secondary hover:bg-subtle sm:h-auto sm:flex-none sm:rounded-lg sm:py-2"
                >
                  Cancel
                </button>
              </Dialog.Close>
              <button
                type="button"
                onClick={handleSaveAll}
                className="tactile-btn inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-medium text-accent-ink hover:opacity-90 sm:h-auto sm:flex-none sm:rounded-lg sm:py-2"
              >
                <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
                Save Changes
              </button>
            </div>
          </div>
          </GlassScope>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
