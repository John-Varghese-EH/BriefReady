import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GET as healthGet } from "@/app/api/health/route";
import { normalizeRedactionBox } from "@/components/ScreenshotRedactionModal";
import {
  buildClientReplyHash,
  mergeClientRepliesIntoBrief,
  parseClientReplyHash,
} from "@/domain/share-link";
import { buildOfflineDeterministicBrief } from "@/domain/verifier";

describe("Round 3 Commitments & Health Contract", () => {
  it("packs shared extension/domain-bundle.js with BriefReadyDomain exports", () => {
    const bundlePath = path.join(process.cwd(), "extension", "domain-bundle.js");
    expect(existsSync(bundlePath)).toBe(true);
    const content = readFileSync(bundlePath, "utf8");
    expect(content).toContain("BriefReadyDomain");
    expect(content).toContain("scanAmbiguities");
    expect(content).toContain("CATEGORY_LABELS");
  });

  it("clamps and filters screenshot redaction boxes accurately", () => {
    expect(normalizeRedactionBox(10, 20, 110, 80, 500, 400)).toEqual({
      x: 10,
      y: 20,
      width: 100,
      height: 60,
    });
    expect(normalizeRedactionBox(200, 200, -10, -20, 500, 400)).toEqual({
      x: 0,
      y: 0,
      width: 200,
      height: 200,
    });
    expect(normalizeRedactionBox(10, 10, 12, 12, 500, 400)).toBeNull();
  });

  it("encodes, decodes, and merges #brief-reply= client answers into a brief", () => {
    const brief = buildOfflineDeterministicBrief(
      "Need a clean website soon. Budget not specified."
    );
    const openQuestion = brief.questions[0];
    expect(openQuestion).toBeDefined();

    const hash = buildClientReplyHash({
      [openQuestion.id]: "Launching 20 March 2027, budget confirmed ₹60,000",
    });
    expect(hash.startsWith("#brief-reply=")).toBe(true);

    const decoded = parseClientReplyHash(hash);
    expect(decoded?.[openQuestion.id]).toBe(
      "Launching 20 March 2027, budget confirmed ₹60,000"
    );

    const merged = mergeClientRepliesIntoBrief(brief, decoded ?? {});
    expect(merged.mergedCount).toBe(1);
    expect(merged.brief.questions.some((q) => q.id === openQuestion.id)).toBe(
      false
    );
    expect(merged.brief.readinessScore).toBeGreaterThanOrEqual(
      brief.readinessScore
    );
    expect(parseClientReplyHash("#brief-reply=bad-data!!!")).toBeNull();
  });

  it("returns zero-secret provider health metadata with Cache-Control: no-store", async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const json = (await res.json()) as {
      status: string;
      providers: Record<string, boolean>;
      redisCircuitBreaker: boolean;
      offlineEngine: boolean;
      zeroPersistence: boolean;
    };
    expect(json.status).toBe("ok");
    expect(typeof json.providers.gemini).toBe("boolean");
    expect(typeof json.providers.adaption).toBe("boolean");
    expect(typeof json.providers.groq).toBe("boolean");
    expect(typeof json.providers.openrouter).toBe("boolean");
    expect(typeof json.redisCircuitBreaker).toBe("boolean");
    expect(json.offlineEngine).toBe(true);
    expect(json.zeroPersistence).toBe(true);
    const serialized = JSON.stringify(json);
    expect(serialized).not.toMatch(/AIza|pt_live_|gsk_|sk-/);
  });
});
