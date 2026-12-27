import { describe, expect, it } from "vitest";
import { buildOfflineDeterministicBrief } from "@/domain/verifier";
import {
  applyClientSignOff,
  buildShareHash,
  parseShareHash,
  verifyClientSignOff,
} from "@/domain/share-link";
import {
  formatLinearMarkdown,
  formatNotionMarkdown,
} from "@/domain/exporters";
import {
  isAllowedJiraDomain,
  PmPushRequestSchema,
} from "@/app/api/pm-push/route";

describe("Round 3 Interactive Client Sign-Off & Native PM Connectors", () => {
  it("completes a full client sign-off round-trip, boosts readiness score, and verifies integrity across #brief= share links", () => {
    const brief = buildOfflineDeterministicBrief(
      "Need a modern website soon with Razorpay checkout."
    );
    const initialScore = brief.readinessScore;
    const missingOrUnclear = brief.items.filter(
      (i) => i.status === "missing" || i.status === "unclear"
    );
    expect(missingOrUnclear.length).toBeGreaterThan(0);

    const answers: Record<string, string> = {};
    for (const item of missingOrUnclear) {
      answers[item.id] = `Confirmed ${item.label} for Phase 1`;
    }

    const signed = applyClientSignOff(
      brief,
      answers,
      "Priya Sharma",
      "2026-12-27T06:00:00.000Z"
    );
    expect(signed.readinessScore).toBe(100);
    expect(signed.readinessScore).toBeGreaterThan(initialScore);

    const check = verifyClientSignOff(signed);
    expect(check.signed).toBe(true);
    expect(check.valid).toBe(true);
    expect(check.record?.signerName).toBe("Priya Sharma");

    const hash = buildShareHash(signed, { scrubPii: true });
    const restored = parseShareHash(hash);
    expect(restored).not.toBeNull();
    expect(restored?.readinessScore).toBe(100);
    const restoredCheck = verifyClientSignOff(restored!);
    expect(restoredCheck.signed).toBe(true);
    expect(restoredCheck.valid).toBe(true);
    expect(restoredCheck.record?.signerName).toBe("Priya Sharma");
  });

  it("detects and rejects tampered client sign-off payloads", () => {
    const brief = buildOfflineDeterministicBrief(
      "Deliver a 5-page website. Budget ₹60,000. Launch on 20 August 2027."
    );
    const signed = applyClientSignOff(
      brief,
      {},
      "Ananya Patel",
      "2026-12-27T06:00:00.000Z"
    );
    expect(verifyClientSignOff(signed).valid).toBe(true);

    // Mutate an item claim after signing -> digest must fail verification
    const tampered = {
      ...signed,
      items: signed.items.map((item, idx) =>
        idx === 0 ? { ...item, claim: "Tampered unauthorized scope change" } : item
      ),
    };
    expect(verifyClientSignOff(tampered).valid).toBe(false);

    // Encode a tampered share link manually and verify parseShareHash rejects it
    const validHash = buildShareHash(signed, { scrubPii: false });
    const decodedJson = JSON.parse(
      Buffer.from(validHash.slice("#brief=".length), "base64url").toString("utf8")
    );
    decodedJson.clientSignOff.signerName = "Imposter Name";
    const forgedHash = `#brief=${Buffer.from(
      JSON.stringify(decodedJson),
      "utf8"
    ).toString("base64url")}`;
    expect(parseShareHash(forgedHash)).toBeNull();
  });

  it("formats Linear and Notion Markdown specs cleanly with client sign-off metadata", () => {
    const brief = buildOfflineDeterministicBrief(
      "Deliver a 4-page website with Stripe checkout. Budget $3,500. Launch on 10 October 2027."
    );
    const signed = applyClientSignOff(
      brief,
      {},
      "Rahul Verma",
      "2026-12-27T06:00:00.000Z"
    );

    const linearMd = formatLinearMarkdown(signed);
    expect(linearMd).toContain("## Scope Spec:");
    expect(linearMd).toContain("Client Sign-Off:");
    expect(linearMd).toContain("Rahul Verma");
    expect(linearMd).toContain("### Acceptance Checklist");

    const notionMd = formatNotionMarkdown(signed);
    expect(notionMd).toContain("| Readiness Score |");
    expect(notionMd).toContain("Rahul Verma");
    expect(notionMd).toContain("## Verified Scope Pillars");
  });

  it("enforces strict Atlassian Cloud host allowlist and schema validation for /api/pm-push", () => {
    expect(isAllowedJiraDomain("zekoy-team.atlassian.net")).toBe(true);
    expect(isAllowedJiraDomain("https://acme.atlassian.net/")).toBe(true);
    // Reject SSRF targets, localhost, private IPs, and spoofed domains
    expect(isAllowedJiraDomain("127.0.0.1")).toBe(false);
    expect(isAllowedJiraDomain("169.254.169.254")).toBe(false);
    expect(isAllowedJiraDomain("localhost:8080")).toBe(false);
    expect(isAllowedJiraDomain("atlassian.net.evil.com")).toBe(false);
    expect(isAllowedJiraDomain("evil-atlassian.net")).toBe(false);

    const validLinear = PmPushRequestSchema.safeParse({
      provider: "linear",
      apiKey: "lin_api_test_1234567890",
      teamId: "TEAM-123",
      projectTitle: "Acme Site",
      summary: "Summary",
      readinessScore: 85,
      markdownBody: "## Spec",
      checklistTitles: ["Deliver website"],
    });
    expect(validLinear.success).toBe(true);

    const invalidJiraKey = PmPushRequestSchema.safeParse({
      provider: "jira",
      siteDomain: "acme.atlassian.net",
      email: "dev@acme.com",
      apiToken: "token_1234567890",
      projectKey: "invalid key!",
      projectTitle: "Acme Site",
      summary: "Summary",
      readinessScore: 85,
      markdownBody: "## Spec",
      checklistTitles: [],
    });
    expect(invalidJiraKey.success).toBe(false);
  });
});
