import { describe, expect, it } from "vitest";
import { assessCommercialRisk } from "@/domain/estimator";
import { SAMPLE_BRIEFS } from "@/domain/samples";
import { scanAmbiguities } from "@/domain/scanner";
import { buildOfflineDeterministicBrief } from "@/domain/verifier";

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

  it("recommends Do Not Quote Yet with buffer on contradictory or low-readiness briefs", () => {
    const brief = buildOfflineDeterministicBrief(SAMPLE_BRIEFS[2].text);
    const assessment = assessCommercialRisk(brief);
    expect(assessment.verdict).toBe("Do Not Quote Yet");
    expect(assessment.riskLevel).toBe("high");
    expect(assessment.recommendedBufferPct).toBeGreaterThanOrEqual(20);
  });
});
