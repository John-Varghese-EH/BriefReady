import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";
import {
  ALLOWED_IMAGE_MIMES,
  isValidImageMagicBytes,
} from "@/server/media-safety";
import {
  DEFAULT_ADAPTION_VISION_MODEL,
  extractImageTextWithAdaption,
} from "@/server/providers/adaption";
import {
  classifyGeminiError,
  extractInteractionText,
  resolveByokGeminiModel,
  resolveGeminiModel,
  sanitizeApiKey,
} from "@/server/providers/gemini";
import {
  ProviderError,
  hasInvalidApiKeyChars,
} from "@/server/providers/types";
import { NO_STORE_HEADERS } from "@/server/http-headers";
import { checkEndpointRateLimit } from "@/server/rate-limit";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_IMAGE_MULTIPART_BYTES = MAX_IMAGE_BYTES + 256 * 1024;

export async function POST(request: NextRequest) {
  const byokProvider = request.headers.get("x-byok-provider")?.trim().toLowerCase();
  const rawByokHeader = request.headers.get("x-byok-key");
  if ((byokProvider === "gemini" || byokProvider === "adaption") && hasInvalidApiKeyChars(rawByokHeader)) {
    return NextResponse.json(
      { error: "API key contains invalid characters. Paste a clean ASCII key." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
  const byokKey = sanitizeApiKey(rawByokHeader ?? "");
  const byokModel = request.headers.get("x-byok-model")?.trim().slice(0, 128) || null;
  const byokConfigured = Boolean(byokProvider || byokKey);
  const usingGeminiByok = byokProvider === "gemini" && Boolean(byokKey);
  const usingAdaptionByok = byokProvider === "adaption" && Boolean(byokKey);

  const rate = await checkEndpointRateLimit(
    request.headers,
    byokConfigured ? "extract-image-byok" : "extract-image",
    byokConfigured ? 30 : 10,
    60_000,
    { failClosedOnRedisError: !byokConfigured }
  );
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error:
          "Screenshot OCR rate limit reached. Wait a minute or add your own Gemini key in Settings.",
      },
      { status: 429, headers: NO_STORE_HEADERS }
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_MULTIPART_BYTES) {
    return NextResponse.json(
      { error: "Image upload exceeds the 4 MB size limit." },
      { status: 413, headers: NO_STORE_HEADERS }
    );
  }

  const geminiKey = byokConfigured
    ? usingGeminiByok
      ? byokKey
      : ""
    : sanitizeApiKey(process.env.GEMINI_API_KEY ?? "");
  const adaptionKey = byokConfigured
    ? usingAdaptionByok
      ? byokKey
      : ""
    : sanitizeApiKey(process.env.ADAPTION_API_KEY ?? "");

  if (!geminiKey && !adaptionKey) {
    return NextResponse.json(
      {
        error: byokConfigured
          ? "BYOK mode is active, so the trial server key is not used. Add a Gemini or Adaption AI API key in Settings -> AI & Keys for screenshot extraction."
          : "Image/screenshot extraction requires a Gemini or Adaption AI API key. Add one in Settings -> AI & Keys, or paste the message text directly.",
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Invalid multipart upload payload." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Missing image file." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const normalizedImageMime = (file.type || "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(normalizedImageMime)) {
    return NextResponse.json(
      { error: "Supported image formats: PNG, JPEG, WebP, GIF." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "Image must be between 1 byte and 4 MB." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    if (!isValidImageMagicBytes(bytes, normalizedImageMime)) {
      return NextResponse.json(
        { error: "Image file signature does not match its declared format." },
        { status: 415, headers: NO_STORE_HEADERS }
      );
    }

    const buffer = Buffer.from(arrayBuffer);
    const base64 = buffer.toString("base64");

    if (usingAdaptionByok) {
      const result = await extractImageTextWithAdaption({
        base64,
        mimeType: normalizedImageMime,
        apiKey: adaptionKey,
        model: byokModel || DEFAULT_ADAPTION_VISION_MODEL,
      });
      if (!result.text) {
        return NextResponse.json(
          { error: "No readable text found in this image." },
          { status: 422, headers: NO_STORE_HEADERS }
        );
      }
      return NextResponse.json(
        { text: result.text.slice(0, 8000), engine: result.engine },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    if (geminiKey) {
      const model = usingGeminiByok
        ? resolveByokGeminiModel(byokModel)
        : resolveGeminiModel(null);
      try {
        const ai = new GoogleGenAI({
          apiKey: geminiKey,
          httpOptions: { timeout: 30_000 },
        });
        const interaction = await ai.interactions.create({
          model,
          store: false,
          input: [
            {
              type: "image",
              data: base64,
              mime_type: normalizedImageMime as "image/png" | "image/jpeg" | "image/webp" | "image/gif",
            },
            {
              type: "text",
              text: "Transcribe all visible client requirements, chat messages, design notes, hex colors, fonts, budgets, and deadlines from this image verbatim as clean plain text. Do not invent or guess anything not visible.",
            },
          ],
        });

        const text = extractInteractionText(interaction);
        if (!text) {
          return NextResponse.json(
            { error: "No readable text found in this image." },
            { status: 422, headers: NO_STORE_HEADERS }
          );
        }

        return NextResponse.json(
          { text: text.slice(0, 8000), engine: model },
          { status: 200, headers: NO_STORE_HEADERS }
        );
      } catch (geminiErr) {
        if (!adaptionKey) throw geminiErr;
      }
    }

    const fallback = await extractImageTextWithAdaption({
      base64,
      mimeType: normalizedImageMime,
      apiKey: adaptionKey,
      model: DEFAULT_ADAPTION_VISION_MODEL,
    });
    if (!fallback.text) {
      return NextResponse.json(
        { error: "No readable text found in this image." },
        { status: 422, headers: NO_STORE_HEADERS }
      );
    }
    return NextResponse.json(
      { text: fallback.text.slice(0, 8000), engine: fallback.engine },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof ProviderError) {
      const responseStatus = [400, 401, 403, 404, 429, 504].includes(err.status)
        ? err.status
        : 502;
      return NextResponse.json(
        { error: err.message },
        { status: responseStatus, headers: NO_STORE_HEADERS }
      );
    }
    const model = usingGeminiByok
      ? resolveByokGeminiModel(byokModel)
      : resolveGeminiModel(null);
    const classified = classifyGeminiError(err, model);
    const responseStatus = [400, 401, 403, 404, 429, 504].includes(classified.status)
      ? classified.status
      : 502;
    return NextResponse.json(
      { error: classified.userMessage },
      { status: responseStatus, headers: NO_STORE_HEADERS }
    );
  }
}
