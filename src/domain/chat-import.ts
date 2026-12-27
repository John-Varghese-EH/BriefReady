import JSZip from "jszip";
import { extractTextFromPdfBuffer } from "./pdf-import";

export interface ChatMessage {
  id: string;
  timestamp: string;
  sender: string;
  text: string;
}

export interface ParsedChatThread {
  sourceName: string;
  format: "whatsapp" | "json" | "email" | "pdf" | "plain";
  participants: string[];
  messages: ChatMessage[];
  omittedMediaCount: number;
  mediaAttachments: string[];
}

export interface StitchedScreenshotsResult {
  stitchedText: string;
  screenshotCount: number;
  deduplicatedLines: number;
  truncated: boolean;
}

function normalizeOverlapLine(line: string): string {
  return line
    .toLowerCase()
    .replace(/[\u200E\u200F\u202A-\u202E]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function stitchMultiScreenshotTexts(
  rawPages: string[],
  options?: { maxChars?: number }
): StitchedScreenshotsResult {
  const maxChars = options?.maxChars ?? 8000;
  const cleanedPages = rawPages
    .map((page) =>
      page
        .replace(/\r\n/g, "\n")
        .split("\n")
        .map((l) => l.trimEnd())
        .filter((l) => l.trim().length > 0)
    )
    .filter((lines) => lines.length > 0);

  if (cleanedPages.length === 0) {
    return {
      stitchedText: "",
      screenshotCount: 0,
      deduplicatedLines: 0,
      truncated: false,
    };
  }

  if (cleanedPages.length === 1) {
    const single = cleanedPages[0].join("\n").trim();
    const truncated = single.length > maxChars;
    let out = single;
    if (truncated) {
      let end = maxChars;
      const code = out.charCodeAt(end - 1);
      if (code >= 0xd800 && code <= 0xdbff) end -= 1;
      out = out.slice(0, end).trimEnd();
    }
    return {
      stitchedText: out,
      screenshotCount: 1,
      deduplicatedLines: 0,
      truncated,
    };
  }

  const dedupedSegments: string[][] = [cleanedPages[0]];
  let deduplicatedLines = 0;

  for (let p = 1; p < cleanedPages.length; p += 1) {
    const prev = dedupedSegments[dedupedSegments.length - 1];
    const curr = cleanedPages[p];
    const maxWindow = Math.min(8, prev.length, curr.length);
    let overlap = 0;

    for (let k = maxWindow; k >= 1; k -= 1) {
      let allMatch = true;
      for (let j = 0; j < k; j += 1) {
        const a = normalizeOverlapLine(prev[prev.length - k + j]);
        const b = normalizeOverlapLine(curr[j]);
        if (!a || a !== b) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        overlap = k;
        break;
      }
    }

    deduplicatedLines += overlap;
    const remainder = curr.slice(overlap);
    if (remainder.length > 0) {
      dedupedSegments.push(remainder);
    }
  }

  const joined = dedupedSegments
    .map((lines, idx) => `--- [Screenshot ${idx + 1}] ---\n${lines.join("\n")}`)
    .join("\n\n")
    .trim();

  const truncated = joined.length > maxChars;
  let stitchedText = joined;
  if (truncated) {
    let end = maxChars;
    const code = stitchedText.charCodeAt(end - 1);
    if (code >= 0xd800 && code <= 0xdbff) end -= 1;
    stitchedText = stitchedText.slice(0, end).trimEnd();
  }

  return {
    stitchedText,
    screenshotCount: cleanedPages.length,
    deduplicatedLines,
    truncated,
  };
}

const MAX_ARCHIVE_BYTES = 15 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 2000;
const MAX_UNCOMPRESSED_TEXT_BYTES = 5 * 1024 * 1024;

// Support '/', '.', and '-' date separators and optional seconds on both iOS and Android exports
const IOS_WA_RE =
  /^\[(\d{1,2}[./-]\d{1,2}[./-]\d{2,4},\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[APap][Mm])?)\]\s+([^:]+):\s*(.*)$/;

const ANDROID_WA_RE =
  /^(\d{1,2}[./-]\d{1,2}[./-]\d{2,4},\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[APap][Mm])?)\s+-\s+([^:]+):\s*(.*)$/;

// WhatsApp system lines with a timestamp prefix and no sender colon (e.g. "Alice changed the group icon")
const WA_SYSTEM_LINE_RE =
  /^(?:\[?\d{1,2}[./-]\d{1,2}[./-]\d{2,4},\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[APap][Mm])?\]?\s+(?:-\s+)?)(?![^:]+:).+$/;

const SYSTEM_NOISE_RE =
  /^(?:messages and calls are end-to-end encrypted|<media omitted>|image omitted|video omitted|audio omitted|sticker omitted|document omitted|this message was deleted|you deleted this message)/i;

function stripBom(input: string): string {
  return input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
}

function extractReadableEmailBody(rawEml: string): {
  sender: string;
  body: string;
} {
  const normalized = stripBom(rawEml).replace(/\r\n/g, "\n");
  const headerEnd = normalized.indexOf("\n\n");
  if (headerEnd === -1) {
    return { sender: "Client", body: normalized.trim() };
  }
  const headerBlock = normalized.slice(0, headerEnd);
  const bodyBlock = normalized.slice(headerEnd + 2).trim();
  const fromMatch = /^From:\s*(.+)$/im.exec(headerBlock);
  const subjectMatch = /^Subject:\s*(.+)$/im.exec(headerBlock);
  const sender = fromMatch ? fromMatch[1].trim().slice(0, 80) : "Client";
  const subjectLine = subjectMatch ? `Subject: ${subjectMatch[1].trim()}\n\n` : "";
  return {
    sender,
    body: `${subjectLine}${bodyBlock}`.trim(),
  };
}

export function parseWhatsAppText(
  rawInput: string,
  sourceName = "chat.txt",
  mediaAttachments: string[] = []
): ParsedChatThread {
  const raw = stripBom(rawInput);
  if (!raw.trim()) {
    throw new Error("The uploaded file is empty.");
  }

  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const messages: ChatMessage[] = [];
  let current: ChatMessage | null = null;
  let omittedMediaCount = 0;
  let sawWhatsAppTimestamp = false;

  for (const rawLine of lines) {
    const line = rawLine.replace(/[\u200E\u200F\u202A-\u202E]/g, "");
    const match = IOS_WA_RE.exec(line) || ANDROID_WA_RE.exec(line);

    if (match) {
      sawWhatsAppTimestamp = true;
      if (current) {
        messages.push(current);
        current = null;
      }
      const [, timestamp, sender, body] = match;
      const trimmedBody = body.trim();
      if (SYSTEM_NOISE_RE.test(trimmedBody)) {
        if (/omitted/i.test(trimmedBody)) omittedMediaCount += 1;
        continue;
      }
      current = {
        id: `msg-${messages.length + 1}`,
        timestamp: timestamp.trim(),
        sender: sender.trim(),
        text: trimmedBody,
      };
    } else if (WA_SYSTEM_LINE_RE.test(line)) {
      sawWhatsAppTimestamp = true;
      // Flush current message so group system notices are never appended onto a speaker's text
      if (current) {
        messages.push(current);
        current = null;
      }
      if (/omitted/i.test(line)) omittedMediaCount += 1;
    } else if (current) {
      const trimmed = line.trim();
      if (trimmed && !SYSTEM_NOISE_RE.test(trimmed)) {
        current.text = `${current.text}\n${trimmed}`;
      }
    }
  }

  if (current) {
    messages.push(current);
  }

  if (messages.length === 0) {
    if (sawWhatsAppTimestamp) {
      throw new Error(
        "No readable text messages found in this WhatsApp export (only media placeholders or system notices)."
      );
    }
    if (sourceName.toLowerCase().endsWith(".eml")) {
      const email = extractReadableEmailBody(raw);
      if (!email.body) {
        throw new Error("No readable body text found in this email file.");
      }
      return {
        sourceName,
        format: "email",
        participants: [email.sender],
        messages: [
          {
            id: "msg-1",
            timestamp: "",
            sender: email.sender,
            text: email.body,
          },
        ],
        omittedMediaCount,
        mediaAttachments,
      };
    }
    return {
      sourceName,
      format: "plain",
      participants: ["Client"],
      messages: [
        {
          id: "msg-1",
          timestamp: "",
          sender: "Client",
          text: raw.trim(),
        },
      ],
      omittedMediaCount,
      mediaAttachments,
    };
  }

  const participants = Array.from(new Set(messages.map((m) => m.sender)));

  return {
    sourceName,
    format: "whatsapp",
    participants,
    messages,
    omittedMediaCount,
    mediaAttachments,
  };
}

function parseJsonChatExport(
  rawInput: string,
  sourceName: string
): ParsedChatThread {
  const parsed = JSON.parse(stripBom(rawInput)) as unknown;
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed &&
      typeof parsed === "object" &&
      Array.isArray((parsed as { messages?: unknown[] }).messages)
    ? (parsed as { messages: unknown[] }).messages
    : [];

  const messages: ChatMessage[] = [];
  for (const entry of arr) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const text =
      typeof rec.text === "string"
        ? rec.text
        : typeof rec.content === "string"
        ? rec.content
        : typeof rec.body === "string"
        ? rec.body
        : "";
    if (!text.trim()) continue;
    const sender =
      typeof rec.sender === "string"
        ? rec.sender
        : typeof rec.user === "string"
        ? rec.user
        : typeof rec.author === "string"
        ? rec.author
        : "Participant";
    const timestamp =
      typeof rec.timestamp === "string"
        ? rec.timestamp
        : typeof rec.ts === "string"
        ? rec.ts
        : "";

    messages.push({
      id: `msg-${messages.length + 1}`,
      timestamp,
      sender,
      text: text.trim(),
    });
  }

  if (messages.length === 0) {
    throw new Error("No readable messages found in JSON export.");
  }

  return {
    sourceName,
    format: "json",
    participants: Array.from(new Set(messages.map((m) => m.sender))),
    messages,
    omittedMediaCount: 0,
    mediaAttachments: [],
  };
}

function isMacOsMetadataEntry(name: string): boolean {
  const normalized = name.replace(/\\/g, "/");
  const segments = normalized.split("/");
  return (
    segments.includes("__MACOSX") ||
    segments.some((seg) => seg.startsWith("._"))
  );
}

type StreamableZipObject = JSZip.JSZipObject & {
  internalStream?: (
    type: "uint8array"
  ) => JSZip.JSZipStreamHelper<Uint8Array>;
};

function readZipEntryWithByteCap(
  entry: JSZip.JSZipObject,
  maxBytes: number
): Promise<Uint8Array> {
  const streamable = entry as StreamableZipObject;
  if (typeof streamable.internalStream !== "function") {
    return entry.async("uint8array").then((bytes) => {
      if (bytes.byteLength > maxBytes) {
        throw new Error(
          "Transcript file inside archive exceeds the 5 MB uncompressed safety limit."
        );
      }
      return bytes;
    });
  }
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    let settled = false;

    const stream = streamable.internalStream!("uint8array");
    stream
      .on("data", (chunk: Uint8Array) => {
        if (settled) return;
        total += chunk.byteLength;
        if (total > maxBytes) {
          settled = true;
          stream.pause();
          reject(
            new Error(
              "Transcript file inside archive exceeds the 5 MB uncompressed safety limit."
            )
          );
          return;
        }
        chunks.push(chunk);
      })
      .on("error", (err: unknown) => {
        if (settled) return;
        settled = true;
        reject(err instanceof Error ? err : new Error("Failed to read archive entry."));
      })
      .on("end", () => {
        if (settled) return;
        settled = true;
        const combined = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          combined.set(chunk, offset);
          offset += chunk.byteLength;
        }
        resolve(combined);
      })
      .resume();
  });
}

function decodeUtf8Strictly(bytes: ArrayBuffer | Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error(
      "File does not appear to be valid UTF-8 text. Upload a .txt, .md, .eml, .json, or WhatsApp .zip export."
    );
  }
}

export async function parseChatArchiveBuffer(
  buffer: ArrayBuffer,
  fileName: string
): Promise<ParsedChatThread> {
  if (buffer.byteLength === 0) {
    throw new Error("The uploaded file is empty.");
  }
  if (buffer.byteLength > MAX_ARCHIVE_BYTES) {
    throw new Error("Archive exceeds the 15 MB safety limit.");
  }

  const lower = fileName.toLowerCase();

  if (lower.endsWith(".pdf")) {
    const pdfDoc = await extractTextFromPdfBuffer(buffer, fileName);
    return {
      sourceName: fileName,
      format: "pdf",
      participants: pdfDoc.pages.map((p) => `Page ${p.pageNumber}`),
      messages: pdfDoc.pages.map((p) => ({
        id: `pdf-page-${p.pageNumber}`,
        timestamp: "",
        sender: `Page ${p.pageNumber}`,
        text: p.text,
      })),
      omittedMediaCount: 0,
      mediaAttachments: [],
    };
  }

  if (lower.endsWith(".zip")) {
    const zip = await JSZip.loadAsync(buffer);
    const allEntries = Object.values(zip.files).filter((f) => !f.dir);
    if (allEntries.length > MAX_ZIP_ENTRIES) {
      throw new Error("Archive contains too many files to inspect safely.");
    }

    const entries = allEntries.filter((f) => !isMacOsMetadataEntry(f.name));

    const txtCandidates = entries
      .filter((f) => f.name.toLowerCase().endsWith(".txt"))
      .sort((a, b) => {
        const aScore = /_chat\.txt$|whatsapp/i.test(a.name) ? 0 : 1;
        const bScore = /_chat\.txt$|whatsapp/i.test(b.name) ? 0 : 1;
        return aScore - bScore;
      });

    if (txtCandidates.length === 0) {
      throw new Error(
        "No chat transcript (.txt) found inside this .zip archive. Export from WhatsApp using 'Export Chat' to include _chat.txt."
      );
    }

    const primaryEntry = txtCandidates[0];
    const mediaAttachments = entries
      .filter((f) => f.name !== primaryEntry.name)
      .map((f) => f.name.replace(/^.*[/\\]/, ""));

    const chatBytes = await readZipEntryWithByteCap(
      primaryEntry,
      MAX_UNCOMPRESSED_TEXT_BYTES
    );
    const chatText = decodeUtf8Strictly(chatBytes);
    return parseWhatsAppText(chatText, primaryEntry.name, mediaAttachments);
  }

  const text = decodeUtf8Strictly(buffer);

  if (lower.endsWith(".json")) {
    return parseJsonChatExport(text, fileName);
  }

  return parseWhatsAppText(text, fileName);
}

function safeSliceEnd(str: string, maxChars: number): string {
  if (str.length <= maxChars) return str;
  let start = str.length - maxChars;
  // Avoid cutting a UTF-16 surrogate pair (emoji) in half
  const code = str.charCodeAt(start);
  if (code >= 0xdc00 && code <= 0xdfff && start + 1 < str.length) {
    start += 1;
  }
  return str.slice(start);
}

export function compileChatThreadToBriefInput(
  thread: ParsedChatThread,
  options?: {
    participants?: string[];
    maxMessages?: number;
    maxChars?: number;
  }
): { text: string; includedCount: number; truncated: boolean } {
  const maxMessages = options?.maxMessages ?? 50;
  const maxChars = options?.maxChars ?? 8000;

  // Treat an explicitly passed empty participants array as "0 selected" rather than "all"
  const allowed =
    options?.participants !== undefined ? new Set(options.participants) : null;

  if (maxMessages <= 0 || maxChars <= 0 || (allowed && allowed.size === 0)) {
    return { text: "", includedCount: 0, truncated: false };
  }

  const filtered = allowed
    ? thread.messages.filter((m) => allowed.has(m.sender))
    : thread.messages;

  const recent = filtered.slice(-maxMessages);
  const formattedMessages = recent.map((m) =>
    thread.participants.length > 1 ? `${m.sender}: ${m.text}` : m.text
  );

  // Build from the newest messages backward so includedCount reflects actual messages kept
  let truncated = filtered.length > recent.length;
  const kept: string[] = [];
  let charTotal = 0;

  for (let i = formattedMessages.length - 1; i >= 0; i -= 1) {
    const line = formattedMessages[i];
    const separatorLen = kept.length > 0 ? 1 : 0;
    if (charTotal + separatorLen + line.length <= maxChars) {
      kept.push(line);
      charTotal += separatorLen + line.length;
    } else {
      truncated = true;
      if (kept.length === 0) {
        kept.push(safeSliceEnd(line, maxChars));
      }
      break;
    }
  }

  kept.reverse();

  return {
    text: kept.join("\n").trim(),
    includedCount: kept.length,
    truncated,
  };
}
