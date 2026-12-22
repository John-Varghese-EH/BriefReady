"use client";

import { AlertTriangle, CheckCircle2, Lock, UserCheck } from "lucide-react";
import type { EvidenceStatus } from "@/domain/schemas";

interface EvidenceBadgeProps {
  status: EvidenceStatus;
  compact?: boolean;
  iconOnly?: boolean;
}

const STATUS_STYLES: Record<
  EvidenceStatus,
  {
    label: string;
    bg: string;
    border: string;
    text: string;
    Icon: typeof CheckCircle2;
  }
> = {
  confirmed: {
    label: "Confirmed",
    bg: "bg-[var(--ev-confirmed-bg)]",
    border: "border-[var(--ev-confirmed-border)]",
    text: "text-[var(--ev-confirmed-ink)]",
    Icon: CheckCircle2,
  },
  unclear: {
    label: "Unclear",
    bg: "bg-[var(--ev-unclear-bg)]",
    border: "border-[var(--ev-unclear-border)]",
    text: "text-[var(--ev-unclear-ink)]",
    Icon: AlertTriangle,
  },
  missing: {
    label: "Missing",
    bg: "bg-[var(--ev-missing-bg)]",
    border: "border-[var(--ev-missing-border)]",
    text: "text-[var(--ev-missing-ink)]",
    Icon: Lock,
  },
  user_confirmed: {
    label: "Manual Override",
    bg: "bg-[var(--ev-override-bg)]",
    border: "border-[var(--ev-override-border)]",
    text: "text-[var(--ev-override-ink)]",
    Icon: UserCheck,
  },
};

export function EvidenceBadge({
  status,
  compact = false,
  iconOnly = false,
}: EvidenceBadgeProps) {
  const cfg = STATUS_STYLES[status];
  const Icon = cfg.Icon;

  if (iconOnly) {
    return (
      <span
        role="img"
        aria-label={cfg.label}
        title={cfg.label}
        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${cfg.bg} ${cfg.border} ${cfg.text}`}
      >
        <Icon className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium tracking-tight ${cfg.bg} ${cfg.border} ${cfg.text}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      <span>{compact && status === "user_confirmed" ? "Override" : cfg.label}</span>
    </span>
  );
}
