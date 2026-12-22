import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { getAppUrl } from "@/domain/app-url";
import {
  compileChatThreadToBriefInput,
  parseChatArchiveBuffer,
  parseWhatsAppText,
} from "@/domain/chat-import";
import { extractDesignTokens } from "@/domain/design-tokens";
import { assessCommercialRisk } from "@/domain/estimator";
import {
  formatEmailQuestions,
  formatJiraTasks,
  formatMarkdownBrief,
  formatWhatsAppQuestions,
} from "@/domain/exporters";
import { maskPii, unmaskText } from "@/domain/pii";
import { DEFAULT_PREFERENCES, loadPreferences } from "@/domain/preferences";
import { SAMPLE_BRIEFS } from "@/domain/samples";
import { scanAmbiguities } from "@/domain/scanner";
import { analyzeScopeDrift } from "@/domain/scope-drift";
import {
  buildImportHash,
  buildShareHash,
  parseImportHash,
  parseShareHash,
  scrubBriefForSharing,
} from "@/domain/share-link";
import {
  applyManualOverride,
  buildOfflineDeterministicBrief,
  findQuoteOffsets,
  toggleChecklistItemDone,
} from "@/domain/verifier";
import {
  isAllowedAudioUpload,
  isValidAudioMagicBytes,
  isValidImageMagicBytes,
  resolveSafeAudioFilename,
} from "@/server/media-safety";
import {
  hasInvalidApiKeyChars,
  parseExtractionJson,
  sanitizeHeaderApiKey,
} from "@/server/providers/types";
import { isPrivateIpAddress, isSafePublicHttpsUrl } from "@/server/url-safety";

describe("Security, SSRF, Media Safety & Provider Hardening", () => {
  it("blocks IPv4-mapped IPv6, NAT64, 6to4, ULA, link-local, trailing-dot hosts, and unrecognized IP formats", () => {
    const blockedIps = [
      "::ffff:7f00:1",
      "::ffff:a9fe:a9fe",
      "::ffff:127.0.0.1",
      "::ffff:169.254.169.254",
      "::ffff:0:127.0.0.1",
      "64:ff9b::7f00:1",
      "64:ff9b::169.254.169.254",
      "2002:7f00:0001::1",
      "2002:a9fe:a9fe::1",
      "fc00::1",
      "fd12:3456:789a::1",
      "fe80::1",
      "fec0::1",
      "ff02::1",
      "100::1",
      "2001:db8::1",
      "2001::1",
      "::1",
      "::",
      "not-a-valid-ip",
      "999.999.999.999",
    ];
    for (const ip of blockedIps) {
      expect(isPrivateIpAddress(ip), `expected ${ip} to be blocked`).toBe(true);
    }

    expect(isPrivateIpAddress("8.8.8.8")).toBe(false);
    expect(isPrivateIpAddress("1.1.1.1")).toBe(false);
    expect(isPrivateIpAddress("2606:4700:4700::1111")).toBe(false);

    const blockedUrls = [
      "https://[::ffff:7f00:1]/hook",
      "https://[::ffff:127.0.0.1]/hook",
      "https://[::ffff:a9fe:a9fe]/latest/meta-data",
      "https://localhost./hook",
      "https://metadata.google.internal./computeMetadata/v1/",
      "https://example.local./hook",
      "http://hooks.slack.com/services/T00/B00/XXX",
    ];
    for (const url of blockedUrls) {
      expect(isSafePublicHttpsUrl(url), `expected ${url} to be rejected`).toBe(false);
    }
    expect(isSafePublicHttpsUrl("https://hooks.slack.com/services/T00/B00/XXX")).toBe(
      true
    );
  });

  it("validates audio formats, normalizes image MIME params, and resolves safe audio filenames", () => {
    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(isValidImageMagicBytes(pngHeader, "IMAGE/PNG; charset=utf-8")).toBe(true);
    expect(isValidImageMagicBytes(pngHeader, "image/jpeg")).toBe(false);

    const ftypMp4 = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20]);
    expect(isAllowedAudioUpload("voice.m4a", "video/mp4")).toBe(true);
    expect(isValidAudioMagicBytes(ftypMp4, "voice.m4a", "video/mp4")).toBe(true);

    const flacBytes = new Uint8Array([0x66, 0x4c, 0x61, 0x43, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(isAllowedAudioUpload("note.flac", "audio/x-flac")).toBe(true);
    expect(isValidAudioMagicBytes(flacBytes, "note.flac", "audio/x-flac")).toBe(true);

    const oggBytes = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(isAllowedAudioUpload("note.opus", "audio/opus")).toBe(true);
    expect(isValidAudioMagicBytes(oggBytes, "note.opus", "audio/opus")).toBe(true);
    expect(isAllowedAudioUpload("note.ogg", "application/ogg")).toBe(true);
    expect(isValidAudioMagicBytes(oggBytes, "note.ogg", "application/ogg")).toBe(true);

    expect(resolveSafeAudioFilename("blob", "webm")).toBe("voice-note.webm");
    expect(resolveSafeAudioFilename("", "mp4")).toBe("voice-note.m4a");
    expect(resolveSafeAudioFilename("voice.ogg", "ogg")).toBe("voice.ogg");
  });

  it("sanitizes header API keys, rejects non-ASCII keys, and strips reasoning blocks from model JSON", () => {
    expect(sanitizeHeaderApiKey('  "AIzaSyTest123"  ')).toBe("AIzaSyTest123");
    expect(sanitizeHeaderApiKey("‘sk-test-key’")).toBe("sk-test-key");
    expect(hasInvalidApiKeyChars("AIzaSyTest123")).toBe(false);
    expect(hasInvalidApiKeyChars("AIzaSy\u2014BadKey")).toBe(true);
    expect(hasInvalidApiKeyChars("AIzaSy\nInjected")).toBe(true);

    const parsed = parseExtractionJson(
      '<think>Let me analyze this brief carefully. {"ignored": true}</think>\nHere is the JSON:\n{"projectTitle": "BakeShop", "summary": "Short summary", "items": [], "questions": []}\nHope this helps!',
      "OpenRouter"
    );
    expect(parsed.projectTitle).toBe("BakeShop");
    expect(parsed.summary).toBe("Short summary");
  });
});

describe("PII Masking & Unmasking Edge Cases", () => {
  it("masks US, UK, and international phones without mangling budget ranges", () => {
    const raw =
      "Call +1-555-234-5678, (415) 555-0192, or UK 07700 900077. Our budget is ₹15000-25000 or 25000-50000 rupees.";
    const res = maskPii(raw);
    expect(res.maskedText).not.toContain("555-234-5678");
    expect(res.maskedText).not.toContain("(415) 555-0192");
    expect(res.maskedText).not.toContain("07700 900077");
    expect(res.maskedText).toContain("₹15000-25000");
    expect(res.maskedText).toContain("25000-50000 rupees");
    expect(unmaskText(res.maskedText, res.replacements)).toBe(raw);
  });

  it("masks mid-sentence and long addresses, preserves URL trailing punctuation, and protects inner PII when an outer match is allowlisted", () => {
    const longAddr =
      "Address: 221B Baker Street, Building Complex North Wing, Floor 4, Suite 402, Opposite Central Park West, Marylebone, Greater London NW1 6XE, United Kingdom";
    const raw = `Please ship samples to ${longAddr}, and see https://acme.example.com/brief, or email founder@acme.example.com.`;
    const res = maskPii(raw);
    expect(res.maskedText).not.toContain("221B Baker Street");
    expect(res.maskedText).not.toContain("NW1 6XE");
    expect(res.maskedText).toContain(", or email [EMAIL_");
    expect(res.maskedText).not.toContain("https://acme.example.com/brief");
    expect(unmaskText(res.maskedText, res.replacements)).toBe(raw);

    // Allowlisting an address containing an email must still mask the inner email
    const nestedRaw = "Address: 12 Main St, Attn ceo@secret.org, New York 10001";
    const fullScan = maskPii(nestedRaw);
    const addrToken = fullScan.replacements.find((t) =>
      t.token.startsWith("[ADDRESS_")
    );
    expect(addrToken).toBeDefined();
    const withAllow = maskPii(nestedRaw, [addrToken!.original]);
    expect(withAllow.maskedText).not.toContain("ceo@secret.org");
    expect(
      withAllow.replacements.some(
        (t) => t.token.startsWith("[EMAIL_") && t.original === "ceo@secret.org"
      )
    ).toBe(true);

    // Unlabeled physical street address is masked without false positives on ordinary prose
    const unlabeledRaw =
      "Ship samples to 42 MG Road, Indiranagar, Bengaluru 560038, and email team@acme.in. Need 5 Main pages.";
    const unlabeledRes = maskPii(unlabeledRaw);
    expect(unlabeledRes.maskedText).not.toContain("42 MG Road");
    expect(unlabeledRes.maskedText).toContain("[ADDRESS_1]");
    expect(unlabeledRes.maskedText).toContain("[EMAIL_1]");
    expect(unlabeledRes.maskedText).toContain("5 Main pages");
    expect(unmaskText(unlabeledRes.maskedText, unlabeledRes.replacements)).toBe(
      unlabeledRaw
    );
  });

  it("prevents cascading placeholder expansion during unmaskText", () => {
    const raw = "Email a@example.com and literal [EMAIL_1] token.";
    const res = maskPii(raw);
    // Placeholder should not collide with existing [EMAIL_1] in text
    expect(res.replacements[0]?.token).not.toBe("[EMAIL_1]");
    expect(unmaskText(res.maskedText, res.replacements)).toBe(raw);

    // Also unmasks bare tokens when an AI paraphrases away square brackets
    const figma = maskPii("We have a Figma draft at https://figma.com/file/campus-v1.");
    expect(
      unmaskText("Client provides a Figma draft at URL_1 and logos.", figma.replacements)
    ).toBe("Client provides a Figma draft at https://figma.com/file/campus-v1 and logos.");

    // Direct single-pass unmask check even if a token's original value references another placeholder
    const singlePass = unmaskText("[EMAIL_1] [EMAIL_2]", [
      {
        token: "[EMAIL_1]",
        original: "[EMAIL_2]",
        originalStart: 0,
        originalEnd: 9,
        maskedStart: 0,
        maskedEnd: 9,
      },
      {
        token: "[EMAIL_2]",
        original: "real@example.com",
        originalStart: 10,
        originalEnd: 19,
        maskedStart: 10,
        maskedEnd: 19,
      },
    ]);
    expect(singlePass).toBe("[EMAIL_2] real@example.com");
  });
});

describe("Verifier, Design Tokens & Commercial Risk Edge Cases", () => {
  it("handles Turkish dotted I without NaN quote offsets", () => {
    const source = "İstanbul studio needs a 5-page website by 15 March 2027.";
    const span = findQuoteOffsets(source, "15 March 2027");
    expect(span).not.toBeNull();
    expect(Number.isNaN(span!.start)).toBe(false);
    expect(Number.isNaN(span!.end)).toBe(false);
    expect(source.slice(span!.start, span!.end)).toBe("15 March 2027");
  });

  it("eliminates budget, date, ownership, and deliverable false positives", () => {
    const noFalseBudget = buildOfflineDeterministicBrief(
      "We need a 5-page website for 50 users 2 roles with 500 European visitors and $0 down payment."
    );
    const budgetItem = noFalseBudget.items.find((i) => i.pillar === "constraints");
    // Must not extract "rs 2" or "500 euro"; if $0 is detected, it must be unclear
    if (budgetItem) {
      expect(budgetItem.verbatimQuote).not.toMatch(/rs\s*2|500\s*euro/i);
      expect(budgetItem.status).toBe("unclear");
    }

    const commaBudget = buildOfflineDeterministicBrief(
      "Build a 4-page landing website. Budget is ₹10,000, launch on 15th March 2027."
    );
    const commaItem = commaBudget.items.find((i) => i.pillar === "constraints");
    expect(commaItem?.verbatimQuote).toBe("₹10,000");
    expect(commaItem?.status).toBe("confirmed");

    const deadlineItem = commaBudget.items.find((i) => i.pillar === "exact_deadline");
    expect(deadlineItem?.verbatimQuote).toBe("15th March 2027");
    expect(deadlineItem?.status).toBe("confirmed");

    const rangeBudget = buildOfflineDeterministicBrief(
      "Build a 4-page website. Budget ₹20,000 - ₹30,000. Launch maybe 2 weeks. Marketing 10 campaign."
    );
    const rangeItem = rangeBudget.items.find((i) => i.pillar === "constraints");
    expect(rangeItem?.status).toBe("unclear");
    const badDateItem = rangeBudget.items.find((i) => i.pillar === "exact_deadline");
    expect(badDateItem?.status).not.toBe("confirmed");
    expect(badDateItem?.verbatimQuote ?? "").not.toContain("Marketing 10");

    const ownershipDeferred = buildOfflineDeterministicBrief(
      "Build a 5-page website. You handle the brand design and photography."
    );
    const ownershipItem = ownershipDeferred.items.find(
      (i) => i.pillar === "content_ownership"
    );
    expect(ownershipItem?.status).toBe("unclear");

    const uncountedDeliverable = buildOfflineDeterministicBrief(
      "Build a website for iOS and Android."
    );
    const deliv = uncountedDeliverable.items.find((i) => i.id === "det-deliverables");
    expect(deliv?.status).toBe("unclear");
  });

  it("avoids false contradictions on Sample Brief #2 and hourly caps, and restores original Unclear state on override reset", () => {
    const sample2 = buildOfflineDeterministicBrief(SAMPLE_BRIEFS[1].text);
    expect(sample2.contradictions).toEqual([]);

    const hourlyBrief = buildOfflineDeterministicBrief(
      "Need a 5-page enterprise SaaS platform with SSO, analytics, and multi-tenant billing. Rate must be under $200/hr."
    );
    expect(
      hourlyBrief.contradictions.some((c) => c.id === "contradiction-budget-vs-enterprise")
    ).toBe(false);

    // Override an Unclear item, then Reset (empty string) -> must restore original Unclear item & score
    const base = buildOfflineDeterministicBrief(
      "Build a website for our bakery with online ordering, budget around ₹25,000."
    );
    const target = base.items.find((i) => i.status === "unclear");
    expect(target).toBeDefined();
    const originalClaim = target!.claim;
    const originalScore = base.readinessScore;

    const overridden = applyManualOverride(base, target!.id, "Confirmed 5 pages");
    const overriddenItem = overridden.items.find((i) => i.id === target!.id);
    expect(overriddenItem?.status).toBe("user_confirmed");
    expect(overridden.readinessScore).toBeGreaterThan(originalScore);

    const reset = applyManualOverride(overridden, target!.id, "");
    const resetItem = reset.items.find((i) => i.id === target!.id);
    expect(resetItem?.status).toBe("unclear");
    expect(resetItem?.claim).toBe(originalClaim);
    expect(reset.readinessScore).toBe(originalScore);
  });

  it("never rates a brief missing required pillars as Safe to Quote", () => {
    const brief = buildOfflineDeterministicBrief(
      "Build a 5-page marketing website with contact form. Launch on 20 May 2027. Client provides all text and logos. Acceptance sign-off after staging QA."
    );
    // Budget pillar is completely missing
    expect(brief.pillars.find((p) => p.pillar === "constraints")?.status).toBe("missing");
    const risk = assessCommercialRisk(brief);
    expect(risk.verdict).not.toBe("Safe to Quote");
    expect(risk.recommendedBufferPct).toBeGreaterThanOrEqual(15);
  });

  it("rejects CSS injection, ticket hashes, utility classes, and non-font English words in design tokens", () => {
    const raw =
      "We need collab(our team) and rgb(0,0,0; background-image: url(evil)) for Ticket #404 with font-semibold and Courier delivery. Primary font: Plus   Jakarta   Sans and accent #1D4ED8.";
    const tokens = extractDesignTokens(raw);
    expect(tokens.uniqueColors).toEqual(["#1D4ED8"]);
    expect(tokens.uniqueFonts).toEqual(["Plus Jakarta Sans"]);
    const fontMatch = tokens.fonts[0];
    expect(raw.slice(fontMatch.start, fontMatch.end)).toBe("Plus   Jakarta   Sans");
  });
});

describe("Scope Drift, Chat Import, Exporters, Share Links & Utilities", () => {
  it("catches budget cuts, whole-word feature additions, calendar date shifts, and deduplicates overlap", () => {
    const baseline =
      "Build an author blog with interpret tools, budget 45,000 rupees, launch on 15 March 2027.";
    const followUp =
      "Actually add auth login, erp sync, analytics dashboard, reduce budget to 5,000 rupees, and launch on 1 February 2027.";
    const report = analyzeScopeDrift(baseline, followUp);

    expect(
      report.items.some(
        (i) => i.kind === "budget_change" && i.term.includes("5,000")
      )
    ).toBe(true);
    expect(
      report.items.some(
        (i) => i.kind === "timeline_shift" && i.term === "1 February 2027"
      )
    ).toBe(true);
    expect(
      report.items.some((i) => i.term.toLowerCase().includes("auth"))
    ).toBe(true);
    expect(
      report.items.some((i) => i.term.toLowerCase().includes("erp"))
    ).toBe(true);
    // "analytics" must appear at most once (no duplicate new_feature + new_integration)
    const analyticsItems = report.items.filter((i) =>
      i.term.toLowerCase().includes("analytics")
    );
    expect(analyticsItems.length).toBe(1);
  });

  it("hardens chat import against __MACOSX files, media-only chats, empty participant filters, and EML headers", async () => {
    expect(() =>
      parseWhatsAppText(
        "12/03/2026, 10:00 - Alice: <Media omitted>\n12/03/2026, 10:01 - Bob: image omitted"
      )
    ).toThrow(/media/i);

    const thread = parseWhatsAppText(
      "12.03.2026, 10:00:15 - Alice: Need a 5-page website\n12.03.2026, 10:01:20 - Bob: Budget is ₹40,000"
    );
    expect(thread.messages.length).toBe(2);

    const zeroParticipants = compileChatThreadToBriefInput(thread, { participants: [] });
    expect(zeroParticipants.includedCount).toBe(0);
    expect(zeroParticipants.text).toBe("");

    const zeroMax = compileChatThreadToBriefInput(thread, { maxMessages: 0 });
    expect(zeroMax.includedCount).toBe(0);

    const zip = new JSZip();
    zip.file("__MACOSX/._chat.txt", "binary garbage");
    zip.file("chat.txt", "12/03/2026, 10:00 - Alice: Build a 5-page site for ₹50,000");
    const zipBytes = await zip.generateAsync({ type: "arraybuffer" });
    const parsedZip = await parseChatArchiveBuffer(zipBytes, "export.zip");
    expect(parsedZip.messages[0]?.text).toContain("Build a 5-page site");

    const emlBytes = new TextEncoder().encode(
      "From: client@example.com\r\nSubject: Website Brief\r\nDate: Mon, 16 Mar 2026 10:00:00 +0000\r\n\r\nNeed a 5-page website by 20 May 2027."
    );
    const parsedEml = await parseChatArchiveBuffer(
      emlBytes.buffer as ArrayBuffer,
      "brief.eml"
    );
    expect(parsedEml.messages[0]?.text).toContain("Subject: Website Brief");
    expect(parsedEml.messages[0]?.text).toContain("Need a 5-page website");
  });

  it("handles empty question selections, markdown backtick injection, and checklist-driven Jira export", () => {
    const base = buildOfflineDeterministicBrief(
      "Build a 5-page website with ```code``` injection. Budget ₹50,000."
    );
    const waEmpty = formatWhatsAppQuestions(base, new Set());
    expect(waEmpty).toContain("no open clarification questions");
    const emailEmpty = formatEmailQuestions(base, new Set());
    expect(emailEmpty).toContain("no open clarification questions");

    const withBacktickQuote = {
      ...base,
      items: base.items.map((item, idx) =>
        idx === 0 ? { ...item, verbatimQuote: "5-page ```website```" } : item
      ),
    };
    const md = formatMarkdownBrief(withBacktickQuote);
    expect(md).toContain('```` "5-page ```website```" ````');

    const firstChecklist = base.checklist?.[0];
    expect(firstChecklist).toBeDefined();
    const withDone = toggleChecklistItemDone(base, firstChecklist!.id);
    const jira = formatJiraTasks(withDone);
    expect(jira).toContain(`- [x] **TASK-1 [Deliverables]**: ${firstChecklist!.title} _(Done)_`);
    expect(jira).toContain("- [ ] **TASK-2 [Budget & Constraints]**:");
  });

  it("recomputes shared readiness scores from validated items, validates lexicalMatches, and slices surrogates safely", () => {
    const base = buildOfflineDeterministicBrief(
      "Build a 5-page website. Budget ₹50,000. Contact founder@secret.org."
    );
    const scrubbed = scrubBriefForSharing(base);
    expect(scrubbed.sourceText).not.toContain("founder@secret.org");

    const hash = buildShareHash(base);
    const restored = parseShareHash(hash);
    expect(restored).not.toBeNull();
    expect(restored!.readinessScore).toBe(base.readinessScore);

    // Forged snapshot with empty items claiming 100% readiness must be rejected
    const forgedPayload = {
      version: 1,
      projectTitle: "Forged",
      summary: "Forged",
      readinessScore: 100,
      sourceText: "hello",
      items: [],
      pillars: base.pillars.map((p) => ({ ...p, earned: p.weight, status: "confirmed" })),
      questions: [],
      contradictions: [],
      lexicalMatches: [],
    };
    const forgedHash =
      "#brief=" +
      Buffer.from(JSON.stringify(forgedPayload), "utf8")
        .toString("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/g, "");
    expect(parseShareHash(forgedHash)).toBeNull();

    // Invalid lexicalMatch category must be rejected
    const badLexPayload = {
      ...forgedPayload,
      readinessScore: 0,
      pillars: base.pillars.map((p) => ({ ...p, earned: 0, status: "missing" })),
      lexicalMatches: [
        {
          id: "x",
          start: 0,
          end: 5,
          term: "hello",
          category: "invalid_cat",
          riskReason: "bad",
        },
      ],
    };
    const badLexHash =
      "#brief=" +
      Buffer.from(JSON.stringify(badLexPayload), "utf8")
        .toString("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/g, "");
    expect(parseShareHash(badLexHash)).toBeNull();

    // Surrogate-pair safe import hash round-trip
    const emojiSource = "🚀".repeat(4500);
    const importHash = buildImportHash(emojiSource);
    const decodedImport = parseImportHash(importHash);
    expect(decodedImport).not.toBeNull();
    // Ensure no unpaired surrogate at end of sliced string
    const lastCodeUnit = decodedImport!.charCodeAt(decodedImport!.length - 1);
    expect(lastCodeUnit < 0xd800 || lastCodeUnit > 0xdbff).toBe(true);
  });

  it("supports symbol custom risk terms, resilient preferences fallback, and safe app URL normalization", () => {
    const matches = scanAmbiguities("We expect $0 cost and ₹0 deposit for this build.", [
      "$0",
      "₹0",
    ]);
    expect(matches.some((m) => m.term === "$0" && m.category === "custom_risk")).toBe(true);
    expect(matches.some((m) => m.term === "₹0" && m.category === "custom_risk")).toBe(true);

    // Preferences returns fresh copy even outside browser
    const prefsA = loadPreferences();
    prefsA.customRiskTerms.push("mutated-term");
    const prefsB = loadPreferences();
    expect(prefsB.customRiskTerms).toEqual(DEFAULT_PREFERENCES.customRiskTerms);

    const prevAppUrl = process.env.NEXT_PUBLIC_APP_URL;
    try {
      process.env.NEXT_PUBLIC_APP_URL = "/";
      expect(getAppUrl()).toBe("https://briefready.zekoylabs.cv");
      process.env.NEXT_PUBLIC_APP_URL = "https://https://example.com/";
      expect(getAppUrl()).toBe("https://example.com");
      process.env.NEXT_PUBLIC_APP_URL = "briefready.example.com/";
      expect(getAppUrl()).toBe("https://briefready.example.com");
    } finally {
      if (prevAppUrl === undefined) {
        delete process.env.NEXT_PUBLIC_APP_URL;
      } else {
        process.env.NEXT_PUBLIC_APP_URL = prevAppUrl;
      }
    }
  });
});
