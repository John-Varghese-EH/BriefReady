import { describe, expect, it } from "vitest";
import {
  acceptAiResult,
  createIdleAuditSnapshot,
  disableAiAudit,
  enableAiAuditFromCache,
  fallbackToDeterministic,
  getItemProvenance,
  startOptimisticAudit,
} from "@/domain/audit-lifecycle";
import { buildOfflineDeterministicBrief } from "@/domain/verifier";

describe("Optimistic audit lifecycle", () => {
  it("moves idle to deterministic_ready when AI is off", () => {
    const deterministic = buildOfflineDeterministicBrief("Need a 5-page website.");
    const idle = createIdleAuditSnapshot();
    const next = startOptimisticAudit(deterministic, false);

    expect(idle.lifecycle).toBe("idle");
    expect(next.lifecycle).toBe("deterministic_ready");
    expect(next.activeResult).toBe(deterministic);
    expect(next.aiResult).toBeNull();
  });

  it("shows deterministic result while AI is enhancing", () => {
    const deterministic = buildOfflineDeterministicBrief("Need a 5-page website.");
    const next = startOptimisticAudit(deterministic, true);

    expect(next.lifecycle).toBe("ai_enhancing");
    expect(next.activeResult).toBe(deterministic);
    expect(next.deterministicResult).toBe(deterministic);
  });

  it("swaps to ai_verified without losing the deterministic baseline", () => {
    const deterministic = buildOfflineDeterministicBrief("Need a 5-page website.");
    const ai = buildOfflineDeterministicBrief("Need a 5-page website.");
    const started = startOptimisticAudit(deterministic, true);
    const verified = acceptAiResult(started, ai);

    expect(verified.lifecycle).toBe("ai_verified");
    expect(verified.activeResult).toBe(ai);
    expect(verified.deterministicResult).toBe(deterministic);
    expect(verified.aiResult).toBe(ai);
    expect(verified.notice).toBeNull();
  });

  it("falls back to deterministic result with a calm notice on failure", () => {
    const deterministic = buildOfflineDeterministicBrief("Need a 5-page website.");
    const started = startOptimisticAudit(deterministic, true);
    const fallback = fallbackToDeterministic(
      started,
      "Deep AI check timed out. Showing the instant scan."
    );

    expect(fallback.lifecycle).toBe("deterministic_fallback");
    expect(fallback.activeResult).toBe(deterministic);
    expect(fallback.notice).toContain("timed out");
  });

  it("restores cached deterministic and AI results when toggling AI", () => {
    const deterministic = buildOfflineDeterministicBrief("Need a 5-page website.");
    const ai = buildOfflineDeterministicBrief("Need a 5-page website.");
    const verified = acceptAiResult(
      startOptimisticAudit(deterministic, true),
      ai
    );
    const disabled = disableAiAudit(verified);

    expect(disabled.lifecycle).toBe("deterministic_ready");
    expect(disabled.activeResult).toBe(deterministic);
    expect(disabled.aiResult).toBe(ai);

    const enabledAgain = enableAiAuditFromCache(disabled);
    expect(enabledAgain.lifecycle).toBe("ai_verified");
    expect(enabledAgain.activeResult).toBe(ai);
  });

  it("marks new or refined AI items as AI Verified and baseline items as Instant Scan", () => {
    const deterministic = buildOfflineDeterministicBrief(
      "Need a 5-page website with Razorpay checkout."
    );
    const ai = buildOfflineDeterministicBrief(
      "Need a 5-page website with Razorpay checkout."
    );
    const refinedItem = {
      ...ai.items[0],
      claim: "AI refined deliverable claim",
    };
    const baselineItem = deterministic.items[0];

    expect(
      getItemProvenance(baselineItem, deterministic, "ai_verified")
    ).toBe("Instant Scan");
    expect(
      getItemProvenance(refinedItem, deterministic, "ai_verified")
    ).toBe("AI Verified");
    expect(
      getItemProvenance(refinedItem, deterministic, "deterministic_ready")
    ).toBe("Instant Scan");
  });
});
