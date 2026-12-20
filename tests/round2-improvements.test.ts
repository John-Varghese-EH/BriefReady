import { describe, expect, it } from "vitest";
import {
  formatEditableBriefAndChecklist,
  formatMarkdownBrief,
} from "@/domain/exporters";
import {
  buildShareHash,
  parseShareHash,
  scrubBriefForSharing,
} from "@/domain/share-link";
import {
  addCustomChecklistItem,
  applyManualOverride,
  buildDeliverablesChecklist,
  buildOfflineDeterministicBrief,
  removeCustomChecklistItem,
  toggleChecklistItemDone,
  updateBriefMetadata,
  updateChecklistItemTitle,
  updateClientQuestion,
} from "@/domain/verifier";
import {
  isAllowedAudioUpload,
  isValidImageMagicBytes,
} from "@/server/media-safety";

describe("Round 2 Deliverables Checklist, Inline Editors & Smart Questions", () => {
  it("builds a synchronized deliverables checklist and updates it when an item is overridden or reset", () => {
    const brief = buildOfflineDeterministicBrief(
      "Build a modern bakery website quickly."
    );
    const checklist = brief.checklist ?? buildDeliverablesChecklist(brief.items);
    expect(checklist.length).toBe(brief.items.length);

    const budgetItem = brief.items.find((i) => i.pillar === "constraints")!;
    const budgetChkBefore = checklist.find((c) => c.sourceItemId === budgetItem.id);
    expect(budgetChkBefore?.status).toBe("blocked");

    const overridden = applyManualOverride(brief, budgetItem.id, "INR 60,000 fixed");
    const budgetChkAfter = overridden.checklist?.find(
      (c) => c.sourceItemId === budgetItem.id
    );
    expect(budgetChkAfter?.status).toBe("confirmed");
    expect(budgetChkAfter?.title).toContain("INR 60,000 fixed");

    const reset = applyManualOverride(overridden, budgetItem.id, "");
    const budgetChkReset = reset.checklist?.find(
      (c) => c.sourceItemId === budgetItem.id
    );
    expect(budgetChkReset?.status).toBe("blocked");
    expect(budgetChkReset?.title).toContain("To be confirmed");
  });

  it("supports adding, editing, toggling done, and removing custom deliverables checklist items", () => {
    let brief = buildOfflineDeterministicBrief("Need a 5-page website.");
    const initialLen = brief.checklist?.length ?? 0;

    brief = addCustomChecklistItem(brief, "Deploy staging build on Vercel");
    expect(brief.checklist?.length).toBe(initialLen + 1);
    const added = brief.checklist![brief.checklist!.length - 1];
    expect(added.isCustom).toBe(true);
    expect(added.status).toBe("confirmed");

    brief = updateChecklistItemTitle(
      brief,
      added.id,
      "Deploy staging & production on Vercel"
    );
    expect(brief.checklist?.find((c) => c.id === added.id)?.title).toBe(
      "Deploy staging & production on Vercel"
    );

    brief = toggleChecklistItemDone(brief, added.id);
    expect(brief.checklist?.find((c) => c.id === added.id)?.status).toBe("done");

    brief = toggleChecklistItemDone(brief, added.id);
    expect(brief.checklist?.find((c) => c.id === added.id)?.status).toBe(
      "confirmed"
    );

    brief = removeCustomChecklistItem(brief, added.id);
    expect(brief.checklist?.length).toBe(initialLen);
  });

  it("edits brief title, summary, question text, and P0/P1 priority cleanly", () => {
    let brief = buildOfflineDeterministicBrief("Build a modern bakery website quickly.");
    brief = updateBriefMetadata(brief, {
      projectTitle: "Artisan Bakery Storefront",
      summary: "Confirmed scope for initial bakery launch.",
    });
    expect(brief.projectTitle).toBe("Artisan Bakery Storefront");
    expect(brief.summary).toBe("Confirmed scope for initial bakery launch.");

    const firstQ = brief.questions[0];
    const nextPriority = firstQ.priority === "P0" ? "P1" : "P0";
    brief = updateClientQuestion(brief, firstQ.id, {
      question: "Which exact pages do you want in v1?",
      priority: nextPriority,
    });
    const updatedQ = brief.questions.find((q) => q.id === firstQ.id)!;
    expect(updatedQ.question).toBe("Which exact pages do you want in v1?");
    expect(updatedQ.priority).toBe(nextPriority);
  });

  it("includes the Deliverables Checklist in both Markdown and Plain Brief exports", () => {
    const brief = buildOfflineDeterministicBrief(
      "Need a 5-page bakery website with Razorpay by 15/01/2027."
    );
    const md = formatMarkdownBrief(brief);
    expect(md).toContain("## Deliverables Checklist");
    expect(md).toContain("To be confirmed");

    const plain = formatEditableBriefAndChecklist(brief);
    expect(plain).toContain("PROJECT BRIEF:");
    expect(plain).toContain("DELIVERABLES CHECKLIST:");
  });

  it("skips redundant questions for already-confirmed pillars and detects numeric dates & client ownership", () => {
    const completePrompt =
      "Build a website with 5 pages. Client will provide all copy and photos. Launch on 15/01/2027. Fixed budget ₹80,000. Done after 2 revision rounds and sign-off.";
    const brief = buildOfflineDeterministicBrief(completePrompt);

    const deliverables = brief.items.find((i) => i.pillar === "deliverables");
    const ownership = brief.items.find((i) => i.pillar === "content_ownership");
    const deadline = brief.items.find((i) => i.pillar === "exact_deadline");
    const budget = brief.items.find((i) => i.pillar === "constraints");
    const dod = brief.items.find((i) => i.pillar === "definition_of_done");

    expect(deliverables?.status).toBe("confirmed");
    expect(ownership?.status).toBe("confirmed");
    expect(deadline?.status).toBe("confirmed");
    expect(deadline?.verbatimQuote).toBe("15/01/2027");
    expect(budget?.status).toBe("confirmed");
    expect(dod?.status).toBe("confirmed");

    // Already-confirmed deadline, budget, ownership, and DoD should NOT generate redundant questions
    expect(brief.questions.some((q) => q.pillar === "exact_deadline")).toBe(false);
    expect(brief.questions.some((q) => q.pillar === "constraints")).toBe(false);
    expect(brief.questions.some((q) => q.pillar === "definition_of_done")).toBe(false);
  });

  it("prepends a P0 contradiction-resolution question when conflicting constraints exist", () => {
    const brief = buildOfflineDeterministicBrief(
      "Keep it a minimal 1-page site but build a multi-vendor marketplace by Friday."
    );
    expect(brief.contradictions.length).toBeGreaterThanOrEqual(1);
    expect(
      brief.questions.some(
        (q) => q.priority === "P0" && q.id.startsWith("q-contradiction-")
      )
    ).toBe(true);
  });
});

describe("Round 2 Privacy & Media Upload Security Guards", () => {
  it("scrubs sensitive PII from zero-server #brief= Share Proof Links when scrubPii is enabled", () => {
    const raw =
      "Need a 4-page website by 20 Jan 2027. Contact founder@secretbakery.in or +91 98765 43210.\naddress: 14 MG Road, Bengaluru";
    const brief = buildOfflineDeterministicBrief(raw);

    const scrubbed = scrubBriefForSharing(brief);
    expect(scrubbed.sourceText).not.toContain("founder@secretbakery.in");
    expect(scrubbed.sourceText).not.toContain("98765");
    expect(scrubbed.sourceText).not.toContain("14 MG Road");

    const hash = buildShareHash(brief, { scrubPii: true });
    const decoded = parseShareHash(hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.sourceText).not.toContain("founder@secretbakery.in");
    expect(decoded?.sourceText).toContain("[EMAIL_1]");
  });

  it("validates PNG, JPEG, GIF, and WebP magic bytes and rejects spoofed image uploads", () => {
    const validPng = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const validJpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);
    const validWebp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const spoofedHtml = new TextEncoder().encode("<html><script>alert(1)</script></html>");

    expect(isValidImageMagicBytes(validPng, "image/png")).toBe(true);
    expect(isValidImageMagicBytes(validJpeg, "image/jpeg")).toBe(true);
    expect(isValidImageMagicBytes(validWebp, "image/webp")).toBe(true);
    expect(isValidImageMagicBytes(spoofedHtml, "image/png")).toBe(false);
    expect(isValidImageMagicBytes(validPng, "image/jpeg")).toBe(false);
  });

  it("allows valid audio formats and blocks non-audio file uploads for transcription", () => {
    expect(isAllowedAudioUpload("voice.mp3", "audio/mpeg")).toBe(true);
    expect(isAllowedAudioUpload("clip.m4a", "audio/mp4")).toBe(true);
    expect(isAllowedAudioUpload("note.ogg", "application/octet-stream")).toBe(true);
    expect(isAllowedAudioUpload("payload.exe", "application/octet-stream")).toBe(false);
    expect(isAllowedAudioUpload("script.js", "text/javascript")).toBe(false);
  });
});
