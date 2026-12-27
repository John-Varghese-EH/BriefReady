export interface ExtractedPdfPage {
  pageNumber: number;
  text: string;
}

export interface ExtractedPdfDocument {
  sourceName: string;
  pageCount: number;
  pages: ExtractedPdfPage[];
  fullText: string;
  truncatedPages: boolean;
}

const MAX_PDF_BYTES = 10 * 1024 * 1024;
const MAX_PDF_PAGES = 25;
const MAX_STREAM_OUTPUT_BYTES = 2 * 1024 * 1024;

function decodeLatin1(bytes: Uint8Array): string {
  let out = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    out += String.fromCharCode(...slice);
  }
  return out;
}

async function inflateStreamBytes(
  compressed: Uint8Array,
  maxOutputBytes: number
): Promise<Uint8Array | null> {
  // 1. Browser / modern runtime Web Streams DecompressionStream
  if (typeof DecompressionStream !== "undefined") {
    for (const format of ["deflate", "deflate-raw"] as const) {
      try {
        const ds = new DecompressionStream(format);
        const writer = ds.writable.getWriter();
        const copy = new Uint8Array(compressed.byteLength);
        copy.set(compressed);
        void writer.write(copy).then(() => writer.close()).catch(() => {});
        const reader = ds.readable.getReader();
        const chunks: Uint8Array[] = [];
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          total += value.byteLength;
          if (total > maxOutputBytes) {
            await reader.cancel().catch(() => {});
            throw new Error("PDF stream exceeds uncompressed safety limit.");
          }
          chunks.push(value);
        }
        const merged = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.byteLength;
        }
        return merged;
      } catch (err) {
        if (
          err instanceof Error &&
          err.message.includes("uncompressed safety limit")
        ) {
          throw err;
        }
        // Try next deflate framing format
      }
    }
  }

  return null;
}

function unescapePdfLiteral(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === undefined) break;
    i += 1;
    if (next === "n") out += "\n";
    else if (next === "r") out += "\r";
    else if (next === "t") out += "\t";
    else if (next === "b") out += "\b";
    else if (next === "f") out += "\f";
    else if (next === "(" || next === ")" || next === "\\") out += next;
    else if (next === "\r" || next === "\n") {
      if (next === "\r" && raw[i + 1] === "\n") i += 1;
    } else if (next >= "0" && next <= "7") {
      let oct = next;
      if (raw[i + 1] >= "0" && raw[i + 1] <= "7") {
        oct += raw[i + 1];
        i += 1;
        if (raw[i + 1] >= "0" && raw[i + 1] <= "7") {
          oct += raw[i + 1];
          i += 1;
        }
      }
      out += String.fromCharCode(Number.parseInt(oct, 8) & 0xff);
    } else {
      out += next;
    }
  }
  return out;
}

function decodePdfHexString(hexRaw: string): string {
  const cleaned = hexRaw.replace(/\s+/g, "");
  if (!cleaned) return "";
  const padded = cleaned.length % 2 === 1 ? `${cleaned}0` : cleaned;
  const bytes: number[] = [];
  for (let i = 0; i < padded.length; i += 2) {
    const val = Number.parseInt(padded.slice(i, i + 2), 16);
    if (!Number.isNaN(val)) bytes.push(val);
  }
  // UTF-16BE BOM
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = "";
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return out;
  }
  return bytes.map((b) => String.fromCharCode(b)).join("");
}

function extractTextFromContentStream(content: string): string {
  const blocks: string[] = [];
  const btRe = /\bBT\b([\s\S]*?)\bET\b/g;
  let blockMatch: RegExpExecArray | null;

  while ((blockMatch = btRe.exec(content)) !== null) {
    const body = blockMatch[1];
    let currentLine = "";
    const lines: string[] = [];
    let i = 0;

    const flushLine = () => {
      const cleaned = currentLine.replace(/[ \t]+/g, " ").trim();
      if (cleaned) lines.push(cleaned);
      currentLine = "";
    };

    const readLiteral = (start: number): { text: string; nextIndex: number } => {
      let depth = 1;
      let j = start + 1;
      let buf = "";
      while (j < body.length && depth > 0) {
        const c = body[j];
        if (c === "\\") {
          buf += c + (body[j + 1] ?? "");
          j += 2;
          continue;
        }
        if (c === "(") depth += 1;
        else if (c === ")") {
          depth -= 1;
          if (depth === 0) {
            j += 1;
            break;
          }
        }
        buf += c;
        j += 1;
      }
      return { text: unescapePdfLiteral(buf), nextIndex: j };
    };

    const readHex = (start: number): { text: string; nextIndex: number } => {
      const close = body.indexOf(">", start + 1);
      if (close === -1) return { text: "", nextIndex: body.length };
      return {
        text: decodePdfHexString(body.slice(start + 1, close)),
        nextIndex: close + 1,
      };
    };

    while (i < body.length) {
      const ch = body[i];
      if (ch === "(") {
        const { text, nextIndex } = readLiteral(i);
        i = nextIndex;
        // Peek operator after literal string
        const tail = body.slice(i, i + 12);
        const opMatch = /^\s*(Tj|'|")/.exec(tail);
        if (opMatch) {
          if (opMatch[1] === "'" || opMatch[1] === '"') {
            flushLine();
          }
          currentLine += text;
          i += opMatch[0].length;
        }
        continue;
      }

      if (ch === "<" && body[i + 1] !== "<") {
        const { text, nextIndex } = readHex(i);
        i = nextIndex;
        const tail = body.slice(i, i + 12);
        const opMatch = /^\s*(Tj|'|")/.exec(tail);
        if (opMatch) {
          if (opMatch[1] === "'" || opMatch[1] === '"') {
            flushLine();
          }
          currentLine += text;
          i += opMatch[0].length;
        }
        continue;
      }

      if (ch === "[") {
        let j = i + 1;
        let arrayText = "";
        while (j < body.length && body[j] !== "]") {
          if (body[j] === "(") {
            const lit = readLiteral(j);
            arrayText += lit.text;
            j = lit.nextIndex;
          } else if (body[j] === "<" && body[j + 1] !== "<") {
            const hex = readHex(j);
            arrayText += hex.text;
            j = hex.nextIndex;
          } else if (body[j] === "-" || (body[j] >= "0" && body[j] <= "9")) {
            let numStr = "";
            while (j < body.length && /[-+0-9.]/.test(body[j])) {
              numStr += body[j];
              j += 1;
            }
            const kerning = Number.parseFloat(numStr);
            if (Number.isFinite(kerning) && kerning <= -140) {
              arrayText += " ";
            }
          } else {
            j += 1;
          }
        }
        if (body[j] === "]") j += 1;
        const tail = body.slice(j, j + 10);
        const tjArr = /^\s*TJ\b/.exec(tail);
        if (tjArr) {
          currentLine += arrayText;
          i = j + tjArr[0].length;
        } else {
          i = j;
        }
        continue;
      }

      // Line positioning operators indicate new visual line
      if (
        (ch === "T" &&
          (body[i + 1] === "*" ||
            body[i + 1] === "d" ||
            body[i + 1] === "D" ||
            body[i + 1] === "m")) &&
        (i === 0 || /\s/.test(body[i - 1])) &&
        (i + 2 >= body.length || /\s/.test(body[i + 2]))
      ) {
        flushLine();
        i += 2;
        continue;
      }

      i += 1;
    }

    flushLine();
    if (lines.length > 0) {
      blocks.push(lines.join("\n"));
    }
  }

  return blocks
    .join("\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractTextFromPdfBuffer(
  buffer: ArrayBuffer,
  sourceName = "document.pdf",
  options?: { maxChars?: number }
): Promise<ExtractedPdfDocument> {
  if (buffer.byteLength === 0) {
    throw new Error("The uploaded PDF file is empty.");
  }
  if (buffer.byteLength > MAX_PDF_BYTES) {
    throw new Error("PDF exceeds the 10 MB local processing limit.");
  }

  const bytes = new Uint8Array(buffer);
  const headerPreview = decodeLatin1(bytes.subarray(0, Math.min(1024, bytes.length)));
  if (!headerPreview.includes("%PDF-")) {
    throw new Error("File is not a valid PDF document.");
  }

  const rawLatin1 = decodeLatin1(bytes);
  if (/\/Encrypt\b/.test(rawLatin1)) {
    throw new Error(
      "This PDF is password-protected or encrypted. Export an unlocked PDF or paste the text directly."
    );
  }

  // Locate every stream ... endstream block and check its preceding object dictionary
  const pages: ExtractedPdfPage[] = [];
  let truncatedPages = false;
  let searchPos = 0;

  while (searchPos < rawLatin1.length) {
    const streamIdx = rawLatin1.indexOf("stream", searchPos);
    if (streamIdx === -1) break;

    const dictWindowStart = Math.max(0, streamIdx - 600);
    const preceding = rawLatin1.slice(dictWindowStart, streamIdx);
    const dictEnd = preceding.lastIndexOf(">>");
    const dictStart = dictEnd >= 0 ? preceding.lastIndexOf("<<", dictEnd) : -1;
    const dictStr = dictStart >= 0 ? preceding.slice(dictStart, dictEnd + 2) : "";

    let dataStart = streamIdx + 6;
    if (rawLatin1[dataStart] === "\r" && rawLatin1[dataStart + 1] === "\n") {
      dataStart += 2;
    } else if (rawLatin1[dataStart] === "\n" || rawLatin1[dataStart] === "\r") {
      dataStart += 1;
    } else {
      searchPos = streamIdx + 6;
      continue;
    }

    const endStreamIdx = rawLatin1.indexOf("endstream", dataStart);
    if (endStreamIdx === -1) break;
    searchPos = endStreamIdx + 9;

    // Skip image XObject streams and font programs
    if (
      /\/Subtype\s*\/Image\b/i.test(dictStr) ||
      /\/Subtype\s*\/Type1C\b/i.test(dictStr) ||
      /\/Type\s*\/XRef\b/i.test(dictStr) ||
      /\/Type\s*\/ObjStm\b/i.test(dictStr)
    ) {
      continue;
    }

    let dataEnd = endStreamIdx;
    while (
      dataEnd > dataStart &&
      (bytes[dataEnd - 1] === 0x0a || bytes[dataEnd - 1] === 0x0d)
    ) {
      dataEnd -= 1;
    }

    const streamBytes = bytes.subarray(dataStart, dataEnd);
    let contentText = "";

    if (/\/Filter\s*(?:\[\s*)?\/FlateDecode\b/i.test(dictStr)) {
      const inflated = await inflateStreamBytes(
        streamBytes,
        MAX_STREAM_OUTPUT_BYTES
      );
      if (!inflated) continue;
      contentText = decodeLatin1(inflated);
    } else if (/\/Filter\b/i.test(dictStr)) {
      // Unsupported binary filter (DCTDecode, CCITTFaxDecode, etc.)
      continue;
    } else {
      contentText = decodeLatin1(streamBytes);
    }

    if (!/\bBT\b/.test(contentText)) continue;
    const extracted = extractTextFromContentStream(contentText);
    if (!extracted) continue;

    if (pages.length >= MAX_PDF_PAGES) {
      truncatedPages = true;
      break;
    }

    pages.push({
      pageNumber: pages.length + 1,
      text: extracted,
    });
  }

  if (pages.length === 0) {
    throw new Error(
      "No embedded text found in this PDF (it may be a scanned image PDF). Export pages as images and use Multi-Screenshot OCR."
    );
  }

  const maxChars = options?.maxChars ?? 8000;
  const joined =
    pages.length === 1
      ? pages[0].text
      : pages
          .map((p) => `--- [Page ${p.pageNumber}] ---\n${p.text}`)
          .join("\n\n");

  let fullText = joined.trim();
  if (fullText.length > maxChars) {
    let end = maxChars;
    const code = fullText.charCodeAt(end - 1);
    if (code >= 0xd800 && code <= 0xdbff) end -= 1;
    fullText = fullText.slice(0, end).trimEnd();
  }

  return {
    sourceName,
    pageCount: pages.length,
    pages,
    fullText,
    truncatedPages,
  };
}
