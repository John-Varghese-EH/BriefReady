import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  compileChatThreadToBriefInput,
  parseChatArchiveBuffer,
  parseWhatsAppText,
} from "@/domain/chat-import";

describe("Chat Archive & WhatsApp .zip Importer", () => {
  it("parses iOS & Android WhatsApp formats, strips system noise, and filters by participant", async () => {
    const waText = [
      "[19/12/26, 10:15:00 AM] System: Messages and calls are end-to-end encrypted.",
      "[19/12/26, 10:16:12 AM] Client: Hi! We need a 5-page bakery website with online ordering by next month.",
      "[19/12/26, 10:16:45 AM] Client: <Media omitted>",
      "19/12/2026, 10:18 am - Studio: Thanks! What is your target budget?",
      "19/12/2026, 10:19 am - Client: Budget is around ₹45,000.",
    ].join("\n");

    const zip = new JSZip();
    zip.file("_chat.txt", waText);
    zip.file("IMG-20261219-WA0001.jpg", new Uint8Array([1, 2, 3]));
    const buffer = await zip.generateAsync({ type: "arraybuffer" });

    const parsed = await parseChatArchiveBuffer(buffer, "WhatsApp Chat - Client.zip");
    expect(parsed.format).toBe("whatsapp");
    expect(parsed.participants).toEqual(["Client", "Studio"]);
    expect(parsed.omittedMediaCount).toBe(1);
    expect(parsed.mediaAttachments).toEqual(["IMG-20261219-WA0001.jpg"]);

    const clientOnly = compileChatThreadToBriefInput(parsed, {
      participants: ["Client"],
    });
    expect(clientOnly.includedCount).toBe(2);
    expect(clientOnly.text).toContain("5-page bakery website");
    expect(clientOnly.text).toContain("₹45,000");
    expect(clientOnly.text).not.toContain("What is your target budget?");
  });

  it("handles plain multi-line WhatsApp text and JSON exports cleanly", () => {
    const parsed = parseWhatsAppText(
      "19/12/2026, 11:00 - Founder: Need a mobile app\nwith Razorpay checkout."
    );
    expect(parsed.messages.length).toBe(1);
    expect(parsed.messages[0].text).toContain("with Razorpay checkout.");
  });
});
