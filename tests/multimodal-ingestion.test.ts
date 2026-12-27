import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { extractTextFromPdfBuffer } from "@/domain/pdf-import";
import {
  parseChatArchiveBuffer,
  stitchMultiScreenshotTexts,
} from "@/domain/chat-import";

function buildSyntheticPdf(
  streams: Array<{ content: string; compress?: boolean }>
): ArrayBuffer {
  const parts: Uint8Array[] = [];
  const enc = new TextEncoder();
  parts.push(enc.encode("%PDF-1.4\n"));

  streams.forEach((s, idx) => {
    const objId = idx + 1;
    const rawBytes = enc.encode(s.content);
    const body = s.compress ? new Uint8Array(deflateSync(rawBytes)) : rawBytes;
    const filterPart = s.compress ? "/Filter /FlateDecode " : "";
    parts.push(
      enc.encode(`${objId} 0 obj\n<< ${filterPart}/Length ${body.byteLength} >>\nstream\n`)
    );
    parts.push(body);
    parts.push(enc.encode("\nendstream\nendobj\n"));
  });

  parts.push(enc.encode("%%EOF\n"));
  const total = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    combined.set(p, offset);
    offset += p.byteLength;
  }
  return combined.buffer;
}

describe("Round 3 Multi-Page RFP PDF & Multi-Screenshot Ingestion", () => {
  it("extracts multi-page uncompressed and FlateDecode PDF streams with page anchors", async () => {
    const pdfBuffer = buildSyntheticPdf([
      {
        content:
          "BT /F1 12 Tf 72 720 Td (Deliver a 5-page website for Acme Corp.) Tj T* (Budget is $4,500.) Tj ET",
        compress: false,
      },
      {
        content:
          "BT /F1 12 Tf 72 720 Td [(Target launch ) -200 (date is 18 July 2027.)] TJ T* (Includes 2 revisions.) Tj ET",
        compress: true,
      },
    ]);

    const extracted = await extractTextFromPdfBuffer(pdfBuffer, "acme-rfp.pdf");
    expect(extracted.pageCount).toBe(2);
    expect(extracted.pages[0].text).toContain("Deliver a 5-page website for Acme Corp.");
    expect(extracted.pages[0].text).toContain("Budget is $4,500.");
    expect(extracted.pages[1].text).toContain("Target launch");
    expect(extracted.pages[1].text).toContain("18 July 2027.");
    expect(extracted.fullText).toContain("--- [Page 1] ---");
    expect(extracted.fullText).toContain("--- [Page 2] ---");
  });

  it("integrates PDF files directly inside parseChatArchiveBuffer with per-page filtering", async () => {
    const pdfBuffer = buildSyntheticPdf([
      { content: "BT (Page one scope: 4-page web app) Tj ET", compress: true },
      { content: "BT (Page two budget: ₹75,000 fixed) Tj ET", compress: true },
    ]);

    const thread = await parseChatArchiveBuffer(pdfBuffer, "client-rfp.pdf");
    expect(thread.format).toBe("pdf");
    expect(thread.participants).toEqual(["Page 1", "Page 2"]);
    expect(thread.messages).toHaveLength(2);
    expect(thread.messages[1].text).toContain("75,000");
  });

  it("rejects scanned image-only PDFs and invalid/non-PDF buffers with actionable messages", async () => {
    const emptyTextPdf = buildSyntheticPdf([
      { content: "q 100 0 0 100 0 0 cm /Im1 Do Q", compress: false },
    ]);
    await expect(
      extractTextFromPdfBuffer(emptyTextPdf, "scanned.pdf")
    ).rejects.toThrow(/scanned image/i);

    const notPdf = new TextEncoder().encode("Hello plain text").buffer;
    await expect(
      extractTextFromPdfBuffer(notPdf, "fake.pdf")
    ).rejects.toThrow(/not a valid PDF/i);
  });

  it("stitches multiple overlapping chat screenshots and deduplicates shared lines automatically", () => {
    const shot1 = [
      "Client: Hey we need a 5-page website",
      "Client: Need Razorpay checkout",
      "Client: Budget is around 45k",
    ].join("\n");
    const shot2 = [
      "Client: Need Razorpay checkout",
      "Client: Budget is around 45k",
      "Client: Launch by 20 August 2027",
      "Client: We will share Figma link",
    ].join("\n");
    const shot3 = [
      "Client: We will share Figma link",
      "Client: Includes 2 revisions for sign-off",
    ].join("\n");

    const stitched = stitchMultiScreenshotTexts([shot1, shot2, shot3]);
    expect(stitched.screenshotCount).toBe(3);
    expect(stitched.deduplicatedLines).toBe(3);
    expect(stitched.stitchedText).toContain("--- [Screenshot 1] ---");
    expect(stitched.stitchedText).toContain("--- [Screenshot 2] ---");
    expect(stitched.stitchedText).toContain("--- [Screenshot 3] ---");
    // Ensure overlapping lines appear only once each
    expect(
      stitched.stitchedText.match(/Need Razorpay checkout/g)?.length
    ).toBe(1);
    expect(
      stitched.stitchedText.match(/We will share Figma link/g)?.length
    ).toBe(1);
    expect(stitched.stitchedText).toContain("Includes 2 revisions for sign-off");
  });
});
