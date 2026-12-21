import { describe, expect, it } from "vitest";
import {
  buildPlainEnglishBrief,
  formatPlainEnglishText,
} from "@/domain/plain-english";
import { SAMPLE_BRIEFS } from "@/domain/samples";
import {
  applyManualOverride,
  buildOfflineDeterministicBrief,
} from "@/domain/verifier";

describe("Plain-English Point-Wise Requirements Summary", () => {
  it("produces 6 concise point-wise requirements and translates vague/complex asks into simple wording", () => {
    const bakerySample = SAMPLE_BRIEFS.find((s) => s.id === "bakery");
    expect(bakerySample).toBeDefined();
    const brief = buildOfflineDeterministicBrief(bakerySample!.text);
    const summary = buildPlainEnglishBrief(brief);

    expect(summary.requirements.length).toBe(6);
    expect(summary.oneLiner).toContain("of 6 scope areas");
    expect(
      summary.whatClientMeant.some((i) =>
        i.plainMeaning.toLowerCase().includes("copy")
      )
    ).toBe(true);
    expect(
      summary.whatClientMeant.some((i) =>
        i.plainMeaning.toLowerCase().includes("ballpark")
      )
    ).toBe(true);

    const formatted = formatPlainEnglishText(summary, brief.projectTitle);
    expect(formatted).toContain("Requirements (Point-Wise):");
    expect(formatted).toContain("What the Client Actually Meant:");
    expect(formatted).toContain("What to Build:");
  });

  it("highlights clear briefs cleanly when all 6 pillars are confirmed", () => {
    let clearBrief = buildOfflineDeterministicBrief(
      "Build a 5-page marketing website. Client provides all copy, logos, and brand assets. Target launch is 20 May 2027. Fixed budget is ₹60,000. Acceptance sign-off after 2 revision rounds and QA."
    );
    for (const item of clearBrief.items) {
      if (item.status !== "confirmed") {
        clearBrief = applyManualOverride(clearBrief, item.id, "Confirmed scope detail");
      }
    }
    const summary = buildPlainEnglishBrief(clearBrief);
    expect(summary.requirements.every((r) => r.status === "confirmed")).toBe(true);
    expect(summary.oneLiner).toContain("All 6 core scope areas are clearly stated");
  });
});
