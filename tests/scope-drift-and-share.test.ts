import { describe, expect, it } from "vitest";
import {
  analyzeScopeDrift,
  formatChangeOrderMessage,
} from "@/domain/scope-drift";
import {
  buildImportHash,
  buildShareHash,
  parseImportHash,
  parseShareHash,
} from "@/domain/share-link";
import { buildOfflineDeterministicBrief } from "@/domain/verifier";

describe("Scope Drift, Change Order & Zero-Server Proof Links", () => {
  it("encodes and decodes a full compiled brief snapshot via URL hash without a server", () => {
    const original = buildOfflineDeterministicBrief(
      "Need a 4-page bakery website with Razorpay checkout by 15 March 2027. Budget is ₹45,000."
    );
    const hash = buildShareHash(original);
    expect(hash.startsWith("#brief=")).toBe(true);

    const decoded = parseShareHash(hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.projectTitle).toBe(original.projectTitle);
    expect(decoded?.readinessScore).toBe(original.readinessScore);
    expect(decoded?.items.length).toBe(original.items.length);
    expect(decoded?.sourceText).toBe(original.sourceText);
    expect(parseShareHash("#brief=not-valid-base64")).toBeNull();
  });

  it("encodes and decodes browser extension text imports via #import= hash", () => {
    const text = "Hey team, need a dynamic website by next week. Budget ₹25,000.";
    const hash = buildImportHash(text);
    expect(hash.startsWith("#import=")).toBe(true);
    expect(parseImportHash(hash)).toBe(text);
    expect(parseImportHash("#other=123")).toBeNull();
  });

  it("detects out-of-scope features, integrations, timeline shifts, budget changes, and design additions", () => {
    const baseline =
      "Need a simple 3-page website with contact form. Target launch 20 April 2027. Budget ₹40,000. Color #111111, Inter Regular (400).";
    const followUp =
      "One small thing, can you also add a real-time dashboard, Stripe billing, push launch to by Friday, and use #0F172A with Clash Display? New budget ₹55,000.";

    const report = analyzeScopeDrift(baseline, followUp);
    expect(report.verdict).toBe("Change Order Required");
    expect(report.highCount).toBeGreaterThanOrEqual(3);
    expect(report.items.some((i) => i.kind === "new_integration" && i.term.toLowerCase() === "stripe")).toBe(true);
    expect(report.items.some((i) => i.kind === "timeline_shift")).toBe(true);
    expect(report.items.some((i) => i.kind === "budget_change")).toBe(true);
    expect(report.items.some((i) => i.kind === "design_addition" && i.term === "#0F172A")).toBe(true);
    expect(report.items.some((i) => i.kind === "scope_minimizer")).toBe(true);

    const reply = formatChangeOrderMessage("Bakery Website", report);
    expect(reply).toContain("Change Order");
    expect(reply).not.toMatch(/[—–]/);
  });

  it("reports No Drift Detected when follow-up introduces no new scope", () => {
    const baseline = "Need a 4-page website with Razorpay checkout by 15 March 2027.";
    const followUp = "Sounds good, I will send the logo files tomorrow morning.";
    const report = analyzeScopeDrift(baseline, followUp);
    expect(report.highCount).toBe(0);
    expect(report.items.some((i) => i.kind === "new_integration")).toBe(false);
  });
});
