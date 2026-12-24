import { describe, expect, it } from "vitest";
import { getAppUrl } from "@/domain/app-url";
import { assessCommercialRisk } from "@/domain/estimator";
import { formatEmailQuestions } from "@/domain/exporters";
import { SAMPLE_BRIEFS } from "@/domain/samples";
import { scanAmbiguities } from "@/domain/scanner";
import { buildOfflineDeterministicBrief } from "@/domain/verifier";
import { buildSystemInstruction } from "@/server/prompt";

describe("Commercial Risk Assessor & Custom Watchlist", () => {
  it("flags custom studio red-flag terms deterministically", () => {
    const matches = scanAmbiguities(
      "We can offer equity only for a quick fix MVP.",
      ["equity only", "quick fix"]
    );
    const custom = matches.filter((m) => m.category === "custom_risk");
    expect(custom.length).toBe(2);
    expect(custom.map((m) => m.term)).toEqual(["equity only", "quick fix"]);
  });

  it("detects commercial and payment risk terms as the 8th ambiguity class", () => {
    const matches = scanAmbiguities(
      "Can you build a free mockup and we will do revenue share with unlimited revisions after we raise?"
    );
    const commercial = matches.filter((m) => m.category === "commercial_risk");
    expect(commercial.map((m) => m.term)).toEqual([
      "free mockup",
      "revenue share",
      "unlimited revisions",
      "after we raise",
    ]);
  });

  it("recommends Do Not Quote Yet with buffer on contradictory or low-readiness briefs", () => {
    const trap = SAMPLE_BRIEFS.find((s) => s.id === "marketplace-trap")!;
    const brief = buildOfflineDeterministicBrief(trap.text);
    const assessment = assessCommercialRisk(brief);
    expect(assessment.verdict).toBe("Do Not Quote Yet");
    expect(assessment.riskLevel).toBe("high");
    expect(assessment.recommendedBufferPct).toBeGreaterThanOrEqual(20);
  });

  it("includes custom email signature in formatEmailQuestions", () => {
    const bakery = SAMPLE_BRIEFS.find((s) => s.id === "bakery")!;
    const brief = buildOfflineDeterministicBrief(bakery.text);
    const email = formatEmailQuestions(brief, undefined, "Warmly,\nAlex");
    expect(email.endsWith("Warmly,\nAlex")).toBe(true);
  });

  it("forwards customRiskTerms into buildOfflineDeterministicBrief", () => {
    const brief = buildOfflineDeterministicBrief(
      "We can pay with equity only for a website.",
      undefined,
      ["equity only"]
    );
    expect(brief.lexicalMatches.some((m) => m.category === "custom_risk")).toBe(
      true
    );
  });

  it("appends scopeProfile guidance to system instruction when provided", () => {
    const generalPrompt = buildSystemInstruction("general");
    const ecomPrompt = buildSystemInstruction("ecommerce");
    expect(generalPrompt).not.toContain("STUDIO PROFILE");
    expect(ecomPrompt).toContain("STUDIO PROFILE (E-Commerce)");
  });

  it("resolves default app URL to https://briefready.zekoylabs.cv when env vars are unset", () => {
    const prev = process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
    try {
      if (!process.env.VERCEL_PROJECT_PRODUCTION_URL && !process.env.VERCEL_URL) {
        expect(getAppUrl()).toBe("https://briefready.zekoylabs.cv");
      }
    } finally {
      if (prev !== undefined) process.env.NEXT_PUBLIC_APP_URL = prev;
    }
  });
});
