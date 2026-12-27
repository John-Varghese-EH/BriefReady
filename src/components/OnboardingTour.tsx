"use client";

import { ArrowRight, Check, Sparkles, X } from "lucide-react";
import { useState } from "react";

const TOUR_STEPS = [
  {
    title: "1. Paste or Attach Any Client Input",
    body: "Paste an English or Hinglish chat, load a built-in sample, or click + to extract a multi-page RFP PDF, 1 to 6 screenshots, WhatsApp .zip, or voice note locally.",
  },
  {
    title: "2. Audit & Click Any Verified Receipt",
    body: "Press Ctrl+Enter (or Audit Brief) to score all 6 pillars. Every confirmed spec links directly to its exact verbatim quote in the left pane. Press Ctrl+K anytime for quick commands.",
  },
  {
    title: "3. Lock Scope & Export Without Login",
    body: "Click Client Sign-Off to let clients confirm open items via a tamper-checked #brief= link, or open Integrations to export to WhatsApp, Email, Linear, Notion, or Jira.",
  },
];

interface OnboardingTourProps {
  open: boolean;
  onClose: () => void;
}

export function OnboardingTour({ open, onClose }: OnboardingTourProps) {
  const [step, setStep] = useState(0);
  if (!open) return null;

  const current = TOUR_STEPS[step];
  const isLast = step === TOUR_STEPS.length - 1;

  return (
    <aside
      aria-label="Workspace quick guide"
      className="no-print fixed bottom-5 left-5 z-40 w-[min(92vw,340px)] rounded-2xl border border-hairline/90 bg-surface/95 p-4 text-ink shadow-[0_18px_48px_-14px_rgba(0,0,0,0.34)] backdrop-blur-2xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
          <Sparkles className="h-3.5 w-3.5 text-ink" strokeWidth={1.6} />
          <span>
            Quick Guide · {step + 1}/{TOUR_STEPS.length}
          </span>
        </div>
        <button
          type="button"
          aria-label="Dismiss quick guide"
          onClick={onClose}
          className="rounded-md p-0.5 text-ink-muted hover:bg-subtle hover:text-ink"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      </div>

      <h3 className="mt-2 text-xs font-semibold text-ink">{current.title}</h3>
      <p className="mt-1 text-[11px] leading-relaxed text-ink-secondary">
        {current.body}
      </p>

      <div className="mt-3.5 flex items-center justify-between gap-2">
        <div className="flex gap-1">
          {TOUR_STEPS.map((_, idx) => (
            <span
              key={idx}
              className={`h-1.5 rounded-full transition-all ${
                idx === step ? "w-5 bg-accent" : "w-1.5 bg-hairline"
              }`}
            />
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {step > 0 && (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="tactile-btn rounded-lg border border-hairline bg-subtle px-2.5 py-1 text-[11px] font-medium text-ink-secondary hover:text-ink"
            >
              Back
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (isLast) {
                setStep(0);
                onClose();
              } else {
                setStep((s) => s + 1);
              }
            }}
            className="tactile-btn inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1 text-[11px] font-medium text-accent-ink hover:opacity-90"
          >
            {isLast ? (
              <>
                <Check className="h-3 w-3" strokeWidth={2} />
                Done
              </>
            ) : (
              <>
                Next
                <ArrowRight className="h-3 w-3" strokeWidth={1.75} />
              </>
            )}
          </button>
        </div>
      </div>
    </aside>
  );
}
