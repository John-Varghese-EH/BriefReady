"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { RotateCw, Settings, X } from "lucide-react";
import { useState } from "react";
import {
  DEFAULT_MODELS,
  THINKING_LEVELS,
  THINKING_LEVEL_LABELS,
  type ByokMode,
  type ByokSettings,
  type ThinkingLevel,
} from "@/domain/preferences";
import { GlassScope } from "./glass";

export interface RerunOverride {
  mode: ByokMode;
  model: string;
  thinkingLevel: ThinkingLevel;
}

interface RerunAuditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  byokSettings: ByokSettings;
  currentProviderLabel: string;
  isAnalyzing: boolean;
  onConfirmRerun: (override?: RerunOverride, saveAsDefault?: boolean) => void;
  onOpenSettings: () => void;
}

const PROVIDER_DISPLAY: Record<Exclude<ByokMode, "demo">, string> = {
  gemini: "Gemini",
  adaption: "Adaption AI",
  groq: "Groq",
  openrouter: "OpenRouter",
  openai: "OpenAI",
};

export function RerunAuditDialog(props: RerunAuditDialogProps) {
  const { open, onOpenChange, byokSettings } = props;
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="no-print fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
        <Dialog.Content className="no-print fixed left-1/2 top-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-hairline bg-surface p-5 shadow-2xl focus:outline-none">
          {open && (
            <RerunAuditDialogBody
              key={`${byokSettings.mode}:${byokSettings.model}:${byokSettings.thinkingLevel}`}
              {...props}
            />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function RerunAuditDialogBody({
  onOpenChange,
  byokSettings,
  currentProviderLabel,
  isAnalyzing,
  onConfirmRerun,
  onOpenSettings,
}: RerunAuditDialogProps) {
  const hasByok =
    byokSettings.mode !== "demo" && byokSettings.apiKey.trim().length > 0;
  const activeMode = byokSettings.mode;

  const [selectedModel, setSelectedModel] = useState(byokSettings.model);
  const [selectedThinking, setSelectedThinking] = useState<ThinkingLevel>(
    byokSettings.thinkingLevel
  );
  const [saveAsDefault, setSaveAsDefault] = useState(false);

  const modelChoices =
    activeMode !== "demo"
      ? Array.from(
          new Set([byokSettings.model, ...DEFAULT_MODELS[activeMode]].filter(Boolean))
        )
      : [];

  const handleConfirm = () => {
    if (hasByok && activeMode !== "demo") {
      onConfirmRerun(
        {
          mode: activeMode,
          model: selectedModel.trim() || DEFAULT_MODELS[activeMode][0],
          thinkingLevel: selectedThinking,
        },
        saveAsDefault
      );
    } else {
      onConfirmRerun(undefined, false);
    }
    onOpenChange(false);
  };

  return (
          <GlassScope>
            <div className="flex items-start justify-between gap-3">
              <div>
                <Dialog.Title className="text-sm font-semibold text-ink">
                  Rerun AI Audit
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  Last run: <span className="font-medium text-ink">{currentProviderLabel}</span>.
                  Re-running replaces the saved AI audit for this message.
                </Dialog.Description>
              </div>
              <Dialog.Close
                aria-label="Close rerun dialog"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-hairline text-ink-secondary transition hover:border-strong hover:text-ink"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.5} />
              </Dialog.Close>
            </div>

            {hasByok && activeMode !== "demo" ? (
              <div className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="rerun-model-input"
                    className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-ink-secondary"
                  >
                    <span>Model ({PROVIDER_DISPLAY[activeMode]} BYOK)</span>
                  </label>
                  <input
                    id="rerun-model-input"
                    type="text"
                    list="rerun-model-options"
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    placeholder={DEFAULT_MODELS[activeMode][0]}
                    className="h-9 w-full rounded-lg border border-hairline bg-canvas px-3 font-mono text-xs text-ink outline-none transition focus:border-accent"
                  />
                  <datalist id="rerun-model-options">
                    {modelChoices.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {modelChoices.slice(0, 5).map((m) => {
                      const active = selectedModel.trim() === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setSelectedModel(m)}
                          className={`rounded-md border px-2 py-0.5 font-mono text-[10px] transition ${
                            active
                              ? "border-accent bg-accent/10 font-semibold text-ink"
                              : "border-hairline bg-subtle/60 text-ink-secondary hover:border-strong hover:text-ink"
                          }`}
                        >
                          {m}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-[11px] font-medium text-ink-secondary">
                    Thinking level
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-hairline bg-subtle/50 p-1">
                    {THINKING_LEVELS.map((level) => {
                      const active = selectedThinking === level;
                      return (
                        <button
                          key={level}
                          type="button"
                          onClick={() => setSelectedThinking(level)}
                          className={`h-8 rounded-lg text-xs font-medium transition ${
                            active
                              ? "bg-surface text-ink shadow-xs ring-1 ring-hairline"
                              : "text-ink-secondary hover:text-ink"
                          }`}
                        >
                          {THINKING_LEVEL_LABELS[level]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={saveAsDefault}
                    onChange={(e) => setSaveAsDefault(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-hairline accent-accent"
                  />
                  <span>Save model and thinking level as default</span>
                </label>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-hairline bg-subtle/50 px-3.5 py-3 text-xs leading-relaxed text-ink-secondary">
                <p>
                  Running on the built-in free trial pool (Gemini free-tier models
                  with balanced thinking). Add your own API key in Settings to pick
                  any model or thinking level.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onOpenChange(false);
                    onOpenSettings();
                  }}
                  className="mt-2.5 inline-flex items-center gap-1.5 font-medium text-ink underline-offset-2 hover:underline"
                >
                  <Settings className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Open AI &amp; Keys Settings</span>
                </button>
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="h-9 rounded-lg border border-hairline bg-surface px-3.5 text-xs font-medium text-ink-secondary transition hover:border-strong hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={handleConfirm}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-4 text-xs font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-50"
              >
                <RotateCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>{isAnalyzing ? "Auditing..." : "Rerun AI Audit"}</span>
              </button>
            </div>
          </GlassScope>
  );
}
