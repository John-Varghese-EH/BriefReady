import { describe, expect, it } from "vitest";
import { maskPii, unmaskText } from "@/domain/pii";
import {
  buildOfflineDeterministicBrief,
  compileHybridBrief,
} from "@/domain/verifier";

describe("Hybrid Dual-Engine Verification & Enhanced Scanners", () => {
  it("masks labeled street addresses locally and preserves round-trip text", () => {
    const raw =
      "Please contact me.\nemail - alice@example.com\nphone - 9876543210\naddress - 42 Residency Road, Bengaluru 560025";
    const masked = maskPii(raw);

    expect(masked.maskedText).toContain("[EMAIL_1]");
    expect(masked.maskedText).toContain("[PHONE_1]");
    expect(masked.maskedText).toContain("[ADDRESS_1]");
    expect(masked.maskedText).not.toContain("42 Residency Road");
    expect(unmaskText(masked.maskedText, masked.replacements)).toBe(raw);
  });

  it("does not re-mask already masked placeholder tokens like [ADDRESS_5]", () => {
    const raw =
      "phone no. [PHONE_3]\nemail - [EMAIL_1]\naddress - [ADDRESS_5]";
    const masked = maskPii(raw);
    expect(masked.maskedCount).toBe(0);
    expect(masked.maskedText).toBe(raw);
  });

  it("allows specific user-approved URLs through PII masking while still protecting other PII", () => {
    const raw =
      "Design ref: https://figma.com/file/abc and contact alice@example.com or 9876543210.";
    const masked = maskPii(raw, new Set(["https://figma.com/file/abc"]));

    expect(masked.maskedText).toContain("https://figma.com/file/abc");
    expect(masked.maskedText).toContain("[EMAIL_1]");
    expect(masked.maskedText).toContain("[PHONE_1]");
    expect(masked.maskedCount).toBe(2);
  });

  it("detects diverse budget formats including suffix currencies, ranges, and contextual caps", () => {
    const samples = [
      { text: "my budget is around 25000 rupees", expectedStatus: "unclear" },
      { text: "budget is 25k to 40k for the site", expectedStatus: "unclear" },
      { text: "Total cost: ₹45,000 fixed", expectedStatus: "confirmed" },
      { text: "We can pay $1.5k/month", expectedStatus: "confirmed" },
      { text: "Budget is 2 lakhs", expectedStatus: "confirmed" },
      { text: "budget: 30,000", expectedStatus: "confirmed" },
    ];

    for (const s of samples) {
      const brief = buildOfflineDeterministicBrief(s.text);
      const budgetItem = brief.items.find((i) => i.pillar === "constraints");
      expect(budgetItem, `Expected budget in "${s.text}"`).toBeDefined();
      expect(budgetItem?.status, `Status for "${s.text}"`).toBe(
        s.expectedStatus
      );
    }
  });

  it("recovers grounded deterministic receipts and named integrations missed by AI", () => {
    const sourceText =
      "Need a dynamic website with Razorpay checkout and booking alerts. Budget is 25000 rupees. Target launch is 15 March 2027.";

    const hybrid = compileHybridBrief({
      sourceText,
      providerLabel: "Gemini 3.5 Flash-Lite",
      extraction: {
        projectTitle: "Booking Website",
        summary: "AI summary of the client message.",
        items: [
          {
            id: "ai-deliv",
            pillar: "deliverables",
            label: "Website",
            claim: "Build a dynamic website.",
            status: "unclear",
            verbatimQuote: "dynamic website",
            riskNote: "Page count unconfirmed.",
          },
          {
            id: "ai-feat",
            pillar: "features",
            label: "Booking Alerts",
            claim: "Includes booking alerts.",
            status: "unclear",
            verbatimQuote: "booking alerts",
            riskNote: "Delivery channel unspecified.",
          },
          // AI intentionally omitted Razorpay integration, budget, and deadline
        ],
        questions: [],
      },
    });

    const budget = hybrid.items.find((i) => i.pillar === "constraints");
    expect(budget?.verbatimQuote).toContain("25000 rupees");
    expect(budget?.status).toBe("confirmed");

    const deadline = hybrid.items.find((i) => i.pillar === "exact_deadline");
    expect(deadline?.verbatimQuote).toBe("15 March 2027");

    const razorpayItem = hybrid.items.find(
      (i) =>
        i.pillar === "features" &&
        i.verbatimQuote?.toLowerCase() === "razorpay"
    );
    expect(razorpayItem).toBeDefined();
    expect(hybrid.providerLabel).toContain("Deterministic Verifier");
  });

  it("prefers actual project budget over UI example prices like nightly rates and ignores font weight Regular (400)", () => {
    const complexMessage =
      "Need a dynamic website. Body Default Inter Regular (400) 14px / 20px. Card Title nightly rate (₹3,499 / night). my budget is around 25000 rupees.";
    const brief = buildOfflineDeterministicBrief(complexMessage);

    const budget = brief.items.find((i) => i.pillar === "constraints");
    expect(budget?.verbatimQuote).toBe("25000 rupees");
    expect(budget?.status).toBe("unclear");

    const regularFlag = brief.lexicalMatches.find(
      (m) => m.term.toLowerCase() === "regular"
    );
    expect(regularFlag).toBeUndefined();
  });

  it("extracts arbitrary fonts and CSS colors structurally without a narrow hardcoded font list", () => {
    const raw =
      "Use Clash Display for hero headings, font-family: 'Satoshi', IBM Plex Sans Regular (400) 14px / 20px, and colors #D95D39, #fff, oklch(62% 0.14 28).";
    const brief = buildOfflineDeterministicBrief(raw);
    const designItem = brief.items.find((i) => i.id === "det-design-specs");

    expect(designItem).toBeDefined();
    expect(designItem?.status).toBe("confirmed");
    expect(designItem?.claim).toContain("Clash Display");
    expect(designItem?.claim).toContain("Satoshi");
    expect(designItem?.claim).toContain("IBM Plex Sans");
    expect(designItem?.claim).toContain("#D95D39");
    expect(designItem?.claim).toContain("oklch(62% 0.14 28)");
  });

  it("still downgrades hallucinated AI quotes without letting deterministic fallback hide the count", () => {
    const sourceText = "Need a simple landing page next week.";

    const hybrid = compileHybridBrief({
      sourceText,
      providerLabel: "Groq LPU",
      extraction: {
        projectTitle: "Landing Page",
        summary: "AI summary.",
        items: [
          {
            id: "ai-budget-fake",
            pillar: "constraints",
            label: "Stated Budget",
            claim: "Budget is ₹5,00,000",
            status: "confirmed",
            verbatimQuote: "₹5,00,000",
            riskNote: null,
          },
        ],
        questions: [],
      },
    });

    expect(hybrid.downgradedHallucinations).toBe(1);
    const budget = hybrid.items.find((i) => i.pillar === "constraints");
    expect(budget?.status).toBe("missing");
    expect(budget?.downgradedFromAi).toBe(true);
    expect(budget?.claim).toBe("To be confirmed");
  });
});
