import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export async function POST(request: NextRequest) {
  const byokProvider = request.headers.get("x-byok-provider")?.trim().toLowerCase();
  const byokKey = request.headers.get("x-byok-key")?.trim();
  const geminiKey =
    (byokProvider === "gemini" && byokKey) ||
    process.env.GEMINI_API_KEY?.trim();

  if (!geminiKey) {
    return NextResponse.json(
      {
        error:
          "Image/screenshot extraction requires a Gemini API key. Add one in Settings -> AI & Keys, or paste the message text directly.",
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

  if (!ALLOWED_MIME.has(file.type)) {
    return NextResponse.json(
      { error: "Supported image formats: PNG, JPEG, WebP, GIF." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "Image must be between 1 byte and 8 MB." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const base64 = buffer.toString("base64");

    const ai = new GoogleGenAI({ apiKey: geminiKey });
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: [
        {
          inlineData: {
            mimeType: file.type,
            data: base64,
          },
        },
        {
          text: "Transcribe all visible client requirements, chat messages, design notes, hex colors, fonts, budgets, and deadlines from this image verbatim as clean plain text. Do not invent or guess anything not visible.",
        },
      ],
    });

    const text = (response.text ?? "").trim();
    if (!text) {
      return NextResponse.json(
        { error: "No readable text found in this image." },
        { status: 422, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { text: text.slice(0, 8000), engine: "gemini-3.5-flash-lite" },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { error: "Could not extract text from image. Verify your Gemini API key." },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}
