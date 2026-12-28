"use client";

import { CheckCircle2, Info, RotateCcw, X, AlertCircle } from "lucide-react";

export interface ToastMessage {
  id: number;
  text: string;
  tone?: "success" | "info" | "error";
  undoable?: boolean;
}

interface ToastBannerProps {
  toast: ToastMessage | null;
  onUndo?: () => void;
  onDismiss: () => void;
}

export function ToastBanner({ toast, onUndo, onDismiss }: ToastBannerProps) {
  if (!toast) return null;

  const tone = toast.tone ?? "info";
  const Icon =
    tone === "success"
      ? CheckCircle2
      : tone === "error"
        ? AlertCircle
        : Info;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-5 right-5 z-50 flex max-w-[min(92vw,380px)] items-center gap-2.5 rounded-2xl border border-hairline/90 bg-surface/95 px-3.5 py-2.5 text-xs text-ink shadow-[0_16px_42px_-12px_rgba(0,0,0,0.32)] backdrop-blur-xl"
    >
      <Icon
        className={`h-4 w-4 shrink-0 ${
          tone === "success"
            ? "text-[#10B981]"
            : tone === "error"
              ? "text-[var(--ev-missing-ink)]"
              : "text-ink-secondary"
        }`}
        strokeWidth={1.75}
      />
      <span className="min-w-0 flex-1 leading-snug text-ink">{toast.text}</span>
      {toast.undoable && onUndo && (
        <button
          type="button"
          onClick={() => {
            onUndo();
            onDismiss();
          }}
          className="tactile-btn inline-flex shrink-0 items-center gap-1 rounded-lg border border-strong bg-subtle px-2 py-1 text-[11px] font-semibold text-ink hover:border-ink-muted"
        >
          <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
          Undo
        </button>
      )}
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={onDismiss}
        className="shrink-0 rounded-md p-0.5 text-ink-muted hover:bg-subtle hover:text-ink"
      >
        <X className="h-3.5 w-3.5" strokeWidth={1.75} />
      </button>
    </div>
  );
}
