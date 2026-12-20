import JSZip from "jszip";

export interface ChatMessage {
  id: string;
  timestamp: string;
  sender: string;
  text: string;
}

export interface ParsedChatThread {
  sourceName: string;
  format: "whatsapp" | "json" | "email" | "plain";
  participants: string[];
  messages: ChatMessage[];
  omittedMediaCount: number;
  mediaAttachments: string[];
}

const IOS_WA_RE =
  /^\[(\d{1,2}\/\d{1,2}\/\d{2,4},\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[APap][Mm])?)\]\s+([^:]+):\s*(.*)$/;

const ANDROID_WA_RE =
  /^(\d{1,2}\/\d{1,2}\/\d{2,4},\s*\d{1,2}:\d{2}(?:\s*[APap][Mm])?)\s+-\s+([^:]+):\s*(.*)$/;

const SYSTEM_NOISE_RE =
  /^(?:messages and calls are end-to-end encrypted|<media omitted>|image omitted|video omitted|audio omitted|sticker omitted|document omitted|this message was deleted|you deleted this message)/i;

export function parseWhatsAppText(
  raw: string,
  sourceName = "chat.txt",
  mediaAttachments: string[] = []
): ParsedChatThread {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const messages: ChatMessage[] = [];
  let current: ChatMessage | null = null;
  let omittedMediaCount = 0;

  for (const rawLine of lines) {
    const line = rawLine.replace(/[\u200E\u200F\u202A-\u202E]/g, "");
    const match = IOS_WA_RE.exec(line) || ANDROID_WA_RE.exec(line);

    if (match) {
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

  if (messages.length === 0 && raw.trim()) {
    return {
      sourceName,
      format: sourceName.toLowerCase().endsWith(".eml") ? "email" : "plain",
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
  raw: string,
  sourceName: string
): ParsedChatThread {
  const parsed = JSON.parse(raw) as unknown;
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

export async function parseChatArchiveBuffer(
  buffer: ArrayBuffer,
  fileName: string
): Promise<ParsedChatThread> {
  const lower = fileName.toLowerCase();

  if (lower.endsWith(".zip")) {
    const zip = await JSZip.loadAsync(buffer);
    const entries = Object.values(zip.files).filter((f) => !f.dir);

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

    const mediaAttachments = entries
      .filter((f) => f.name !== txtCandidates[0].name)
      .map((f) => f.name);

    const chatText = await txtCandidates[0].async("string");
    return parseWhatsAppText(chatText, txtCandidates[0].name, mediaAttachments);
  }

  const text = new TextDecoder("utf-8").decode(buffer);

  if (lower.endsWith(".json")) {
    return parseJsonChatExport(text, fileName);
  }

  return parseWhatsAppText(text, fileName);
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
  const allowed =
    options?.participants && options.participants.length > 0
      ? new Set(options.participants)
      : null;

  const filtered = allowed
    ? thread.messages.filter((m) => allowed.has(m.sender))
    : thread.messages;

  const recent = filtered.slice(-maxMessages);
  const formattedLines = recent.map((m) =>
    thread.participants.length > 1 ? `${m.sender}: ${m.text}` : m.text
  );

  let combined = formattedLines.join("\n");
  let truncated = filtered.length > recent.length;

  if (combined.length > maxChars) {
    combined = combined.slice(combined.length - maxChars);
    const firstNewline = combined.indexOf("\n");
    if (firstNewline > 0 && firstNewline < 200) {
      combined = combined.slice(firstNewline + 1);
    }
    truncated = true;
  }

  return {
    text: combined.trim(),
    includedCount: recent.length,
    truncated,
  };
}
