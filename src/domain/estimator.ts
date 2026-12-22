import type { CompiledBrief } from "./verifier";

export interface CommercialRiskAssessment {
  verdict: "Do Not Quote Yet" | "Conditional Estimate Only" | "Safe to Quote";
  riskLevel: "high" | "moderate" | "low";
  recommendedBufferPct: number;
  summary: string;
}

export function assessCommercialRisk(
  brief: CompiledBrief
): CommercialRiskAssessment {
  const missingCount = brief.items.filter((i) => i.status === "missing").length;
  const unclearCount = brief.items.filter((i) => i.status === "unclear").length;
  const contradictionCount = brief.contradictions.length;
  const hasHighSeverityContradiction = brief.contradictions.some(
    (c) => (c.severity ?? "high") === "high"
  );
  const customFlagCount = brief.lexicalMatches.filter(
    (m) => m.category === "custom_risk"
  ).length;
  const hasDowngradedHallucinations = brief.downgradedHallucinations > 0;

  if (
    contradictionCount > 0 ||
    hasHighSeverityContradiction ||
    hasDowngradedHallucinations ||
    brief.readinessScore < 50
  ) {
    const buffer = Math.min(40, 20 + contradictionCount * 10 + customFlagCount * 5);
    return {
      verdict: "Do Not Quote Yet",
      riskLevel: "high",
      recommendedBufferPct: buffer,
      summary:
        contradictionCount > 0
          ? `Contradictory requirements detected alongside ${missingCount} unconfirmed ${missingCount === 1 ? "pillar" : "pillars"}. Resolve P0 blockers before issuing a fixed price.`
          : `${missingCount} missing and ${unclearCount} unclear scope pillars create high change-order risk.`,
    };
  }

  if (
    brief.readinessScore < 80 ||
    missingCount > 0 ||
    unclearCount > 0 ||
    customFlagCount > 0
  ) {
    const openCount = missingCount + unclearCount;
    return {
      verdict: "Conditional Estimate Only",
      riskLevel: "moderate",
      recommendedBufferPct: 15,
      summary:
        openCount > 0
          ? `Core direction is visible, but ${openCount} open ${openCount === 1 ? "item" : "items"} should be listed as explicit assumptions or To be confirmed.`
          : `${customFlagCount} custom red-flag ${customFlagCount === 1 ? "term was" : "terms were"} detected. Confirm terms before locking fixed pricing.`,
    };
  }

  return {
    verdict: "Safe to Quote",
    riskLevel: "low",
    recommendedBufferPct: 5,
    summary:
      "All primary scope pillars are grounded in client receipts or confirmed overrides.",
  };
}
