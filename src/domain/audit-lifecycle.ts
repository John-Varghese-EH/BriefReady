import type { CompiledBrief, VerifiedBriefItem } from "./verifier";

export type AuditLifecycle =
  | "idle"
  | "deterministic_ready"
  | "ai_enhancing"
  | "ai_verified"
  | "deterministic_fallback";

export type ItemProvenance = "AI Verified" | "Instant Scan";

export interface AuditSnapshot {
  lifecycle: AuditLifecycle;
  deterministicResult: CompiledBrief | null;
  aiResult: CompiledBrief | null;
  activeResult: CompiledBrief | null;
  notice: string | null;
}

export function createIdleAuditSnapshot(): AuditSnapshot {
  return {
    lifecycle: "idle",
    deterministicResult: null,
    aiResult: null,
    activeResult: null,
    notice: null,
  };
}

export function startOptimisticAudit(
  deterministicResult: CompiledBrief,
  aiEnabled: boolean
): AuditSnapshot {
  return {
    lifecycle: aiEnabled ? "ai_enhancing" : "deterministic_ready",
    deterministicResult,
    aiResult: null,
    activeResult: deterministicResult,
    notice: null,
  };
}

export function acceptAiResult(
  snapshot: AuditSnapshot,
  aiResult: CompiledBrief
): AuditSnapshot {
  return {
    ...snapshot,
    lifecycle: "ai_verified",
    aiResult,
    activeResult: aiResult,
    notice: null,
  };
}

export function fallbackToDeterministic(
  snapshot: AuditSnapshot,
  notice: string
): AuditSnapshot {
  return {
    ...snapshot,
    lifecycle: "deterministic_fallback",
    activeResult: snapshot.deterministicResult,
    notice,
  };
}

export function disableAiAudit(snapshot: AuditSnapshot): AuditSnapshot {
  if (!snapshot.deterministicResult) return snapshot;
  return {
    ...snapshot,
    lifecycle: "deterministic_ready",
    activeResult: snapshot.deterministicResult,
    notice: null,
  };
}

export function enableAiAuditFromCache(snapshot: AuditSnapshot): AuditSnapshot {
  if (!snapshot.aiResult) return snapshot;
  return {
    ...snapshot,
    lifecycle: "ai_verified",
    activeResult: snapshot.aiResult,
    notice: null,
  };
}

export function getItemProvenance(
  item: VerifiedBriefItem,
  deterministicResult: CompiledBrief | null,
  lifecycle: AuditLifecycle
): ItemProvenance {
  if (lifecycle !== "ai_verified") return "Instant Scan";
  if (!deterministicResult) return "AI Verified";

  const matchesDeterministic = deterministicResult.items.some(
    (baseline) =>
      baseline.pillar === item.pillar &&
      baseline.status === item.status &&
      baseline.claim === item.claim &&
      (baseline.verbatimQuote ?? "") === (item.verbatimQuote ?? "")
  );

  return matchesDeterministic ? "Instant Scan" : "AI Verified";
}
