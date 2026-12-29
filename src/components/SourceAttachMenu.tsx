"use client";

import {
  AudioLines,
  FileSpreadsheet,
  FileText,
  ImagePlus,
  Loader2,
  Mic,
  MicOff,
  Plus,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { ByokSettings } from "@/domain/preferences";

const ScreenshotRedactionModal = dynamic(
  () =>
    import("./ScreenshotRedactionModal").then(
      (m) => m.ScreenshotRedactionModal
    ),
  { ssr: false }
);

interface SourceAttachMenuProps {
  onInsertText: (text: string, mode: "append" | "replace") => void;
  onOpenChatImport: () => void;
  byokSettings?: ByokSettings;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

const MAX_IMAGE_UPLOAD_BYTES = Math.floor(4.2 * 1024 * 1024);
const TARGET_IMAGE_BYTES = Math.floor(1.5 * 1024 * 1024);

async function resizeImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) {
    return file;
  }
  if (typeof document === "undefined") return file;
  return new Promise<File>((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 2048;
      let { width, height } = img;
      const needsResize = width > maxDim || height > maxDim;
      if (!needsResize && file.size <= TARGET_IMAGE_BYTES) {
        resolve(file);
        return;
      }
      if (needsResize) {
        const scale = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const encode = (mime: "image/webp" | "image/jpeg", quality: number) =>
        new Promise<Blob | null>((done) =>
          canvas.toBlob((blob) => done(blob), mime, quality)
        );
      void (async () => {
        let blob = await encode("image/webp", 0.82);
        let ext = "webp";
        let outMime = "image/webp";
        if (!blob || blob.size > TARGET_IMAGE_BYTES) {
          blob = await encode("image/jpeg", 0.82);
          ext = "jpg";
          outMime = "image/jpeg";
        }
        if (blob && blob.size > TARGET_IMAGE_BYTES) {
          blob = await encode("image/jpeg", 0.68);
        }
        if (!blob) {
          resolve(file);
          return;
        }
        resolve(
          new File([blob], file.name.replace(/\.[^.]+$/, `.${ext}`), {
            type: outMime,
          })
        );
      })();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

function audioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = buffer.length * blockAlign;
  const headerSize = 44;
  const arrayBuffer = new ArrayBuffer(headerSize + dataSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c += 1) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < buffer.length; i += 1) {
    for (let c = 0; c < numChannels; c += 1) {
      let sample = channels[c][i];
      sample = Math.max(-1, Math.min(1, sample));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

const MAX_SAFE_AUDIO_BYTES = Math.floor(4.2 * 1024 * 1024);
const AUDIO_CHUNK_TRIGGER_BYTES = 4 * 1024 * 1024;
const TARGET_WAV_SAMPLE_RATE = 16_000;
const AUDIO_OVERLAP_SEC = 1.5;

function stitchTranscripts(parts: string[]): string {
  const cleaned = parts.map((p) => p.trim()).filter(Boolean);
  if (cleaned.length === 0) return "";
  let combined = cleaned[0];
  for (let i = 1; i < cleaned.length; i += 1) {
    const prevWords = combined.split(/\s+/);
    const nextWords = cleaned[i].split(/\s+/);
    const maxOverlap = Math.min(12, prevWords.length, nextWords.length);
    let overlap = 0;
    for (let k = maxOverlap; k >= 2; k -= 1) {
      const tail = prevWords.slice(-k).join(" ").toLowerCase();
      const head = nextWords.slice(0, k).join(" ").toLowerCase();
      if (tail === head) {
        overlap = k;
        break;
      }
    }
    const appended = nextWords.slice(overlap).join(" ");
    if (appended) {
      combined = `${combined} ${appended}`;
    }
  }
  return combined;
}

async function resampleToMono16k(
  audioBuffer: AudioBuffer
): Promise<AudioBuffer> {
  if (
    audioBuffer.sampleRate === TARGET_WAV_SAMPLE_RATE &&
    audioBuffer.numberOfChannels === 1
  ) {
    return audioBuffer;
  }
  if (typeof OfflineAudioContext === "undefined") {
    return audioBuffer;
  }
  const durationSec = audioBuffer.duration;
  const targetLength = Math.max(1, Math.ceil(durationSec * TARGET_WAV_SAMPLE_RATE));
  const offline = new OfflineAudioContext(
    1,
    targetLength,
    TARGET_WAV_SAMPLE_RATE
  );
  const source = offline.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(offline.destination);
  source.start(0);
  return offline.startRendering();
}

async function chunkAudioIfNeeded(file: File): Promise<File[]> {
  if (file.size <= AUDIO_CHUNK_TRIGGER_BYTES) return [file];
  if (typeof window === "undefined" || typeof AudioContext === "undefined") {
    return [file];
  }
  try {
    const ctx = new AudioContext();
    if (ctx.state === "suspended") await ctx.resume();
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const resampled = await resampleToMono16k(decoded);
    const sampleRate = resampled.sampleRate;
    const channels = resampled.numberOfChannels;
    // Keep each 16-bit PCM WAV chunk strictly under 3.8 MB including header.
    const maxPcmBytes = Math.floor(3.75 * 1024 * 1024) - 44;
    const bytesPerFrame = channels * 2;
    const samplesPerChunk = Math.max(sampleRate * 5, Math.floor(maxPcmBytes / bytesPerFrame));
    const overlapSamples = Math.min(
      Math.floor(samplesPerChunk / 4),
      Math.floor(sampleRate * AUDIO_OVERLAP_SEC)
    );
    const stepSamples = Math.max(1, samplesPerChunk - overlapSamples);
    const totalSamples = resampled.length;
    const chunks: File[] = [];
    for (let start = 0; start < totalSamples; start += stepSamples) {
      const end = Math.min(start + samplesPerChunk, totalSamples);
      const length = end - start;
      if (length <= 0) continue;
      const chunkBuffer = ctx.createBuffer(channels, length, sampleRate);
      for (let c = 0; c < channels; c += 1) {
        const dst = chunkBuffer.getChannelData(c);
        const src = resampled.getChannelData(c);
        for (let i = 0; i < length; i += 1) dst[i] = src[start + i];
      }
      const wavBlob = audioBufferToWav(chunkBuffer);
      chunks.push(
        new File([wavBlob], `voice-chunk-${chunks.length + 1}.wav`, {
          type: "audio/wav",
        })
      );
      if (end >= totalSamples) break;
    }
    await ctx.close();
    return chunks.length ? chunks : [file];
  } catch {
    return [file];
  }
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function SourceAttachMenu({
  onInsertText,
  onOpenChatImport,
  byokSettings,
}: SourceAttachMenuProps) {
  const [open, setOpen] = useState(false);
  const [isDictating, setIsDictating] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [pendingRedactFile, setPendingRedactFile] = useState<File | null>(null);

  const menuRef = useRef<HTMLDivElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const onInsertTextRef = useRef(onInsertText);
  useEffect(() => {
    onInsertTextRef.current = onInsertText;
  }, [onInsertText]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      uploadAbortRef.current?.abort();
    };
  }, []);

  const buildByokHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (byokSettings && byokSettings.mode !== "demo") {
      headers["x-byok-provider"] = byokSettings.mode;
      headers["x-byok-model"] = byokSettings.model;
      if (byokSettings.apiKey.trim()) {
        headers["x-byok-key"] = byokSettings.apiKey.trim();
      }
    }
    return headers;
  };

  const toggleDictation = () => {
    setOpen(false);
    setStatusError(null);

    if (isDictating) {
      recognitionRef.current?.stop();
      setIsDictating(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setStatusError(
        "Live dictation is not supported in this browser. Try Chrome/Edge or upload an audio file."
      );
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.lang = "en-US";

      recognition.onresult = (event) => {
        let finalChunk = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result.isFinal && result[0]?.transcript) {
            finalChunk += `${result[0].transcript.trim()} `;
          }
        }
        if (finalChunk.trim()) {
          onInsertTextRef.current(finalChunk.trim(), "append");
        }
      };

      recognition.onerror = (event) => {
        setIsDictating(false);
        if (event.error === "not-allowed") {
          setStatusError("Microphone permission denied.");
        } else {
          setStatusError("Voice dictation stopped.");
        }
      };

      recognition.onend = () => {
        setIsDictating(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsDictating(true);
    } catch {
      setStatusError("Unable to start microphone dictation.");
    }
  };

  const handleAudioUpload = async (file: File) => {
    if (busyLabel) return;
    setStatusError(null);
    setBusyLabel("Preparing audio...");
    uploadAbortRef.current?.abort();
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    try {
      const chunks = await chunkAudioIfNeeded(file);
      const oversized = chunks.find((c) => c.size > MAX_SAFE_AUDIO_BYTES);
      if (oversized) {
        setStatusError(
          "This audio file exceeds the 4.2 MB limit and could not be decoded locally for chunking. Export a shorter clip or convert to MP3/WAV."
        );
        return;
      }
      const transcripts: string[] = [];
      for (let i = 0; i < chunks.length; i += 1) {
        if (controller.signal.aborted) return;
        setBusyLabel(
          chunks.length > 1
            ? `Transcribing part ${i + 1} of ${chunks.length}...`
            : "Transcribing audio..."
        );
        const form = new FormData();
        form.append("file", chunks[i]);
        const res = await fetch("/api/transcribe", {
          method: "POST",
          headers: buildByokHeaders(),
          signal: controller.signal,
          body: form,
        });
        const data = (await res.json().catch(() => ({}))) as {
          text?: string;
          error?: string;
        };
        if (!res.ok || !data.text) {
          setStatusError(data.error || "Audio transcription failed.");
          return;
        }
        transcripts.push(data.text);
      }
      if (transcripts.length > 0) {
        onInsertTextRef.current(stitchTranscripts(transcripts), "append");
      }
    } catch {
      if (!controller.signal.aborted) {
        setStatusError("Unable to reach transcription endpoint.");
      }
    } finally {
      if (uploadAbortRef.current === controller) {
        uploadAbortRef.current = null;
        setBusyLabel(null);
      }
    }
  };

  const handleImageUploads = async (files: File[]) => {
    if (busyLabel || files.length === 0) return;
    setStatusError(null);
    setStatusNotice(null);
    const MAX_SCREENSHOTS = 6;
    const selected = files.slice(0, MAX_SCREENSHOTS);
    const skippedCount = Math.max(0, files.length - selected.length);
    setBusyLabel(
      selected.length > 1
        ? `Reading screenshot 1/${selected.length}...`
        : "Reading screenshot..."
    );
    uploadAbortRef.current?.abort();
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    try {
      const extractedPages: string[] = [];
      let failedCount = 0;
      let lastError = "";
      for (let i = 0; i < selected.length; i += 1) {
        if (controller.signal.aborted) return;
        setBusyLabel(
          selected.length > 1
            ? `Reading screenshot ${i + 1}/${selected.length}...`
            : "Reading screenshot..."
        );
        const uploadFile = await resizeImageIfNeeded(selected[i]);
        if (uploadFile.size > MAX_IMAGE_UPLOAD_BYTES) {
          failedCount += 1;
          lastError =
            "Image exceeds the 4.2 MB upload limit after compression. Crop or choose a smaller screenshot.";
          continue;
        }
        const form = new FormData();
        form.append("file", uploadFile);
        const res = await fetch("/api/extract-image", {
          method: "POST",
          headers: buildByokHeaders(),
          signal: controller.signal,
          body: form,
        });
        const data = (await res.json().catch(() => ({}))) as {
          text?: string;
          error?: string;
        };
        if (!res.ok || !data.text) {
          failedCount += 1;
          lastError = data.error || "Could not extract text from image.";
          continue;
        }
        extractedPages.push(data.text);
      }

      if (extractedPages.length === 0) {
        setStatusError(lastError || "Could not extract text from images.");
        return;
      }

      const { stitchMultiScreenshotTexts } = await import("@/domain/chat-import");
      const stitched = stitchMultiScreenshotTexts(extractedPages);
      if (stitched.stitchedText) {
        onInsertTextRef.current(stitched.stitchedText, "append");
      }

      if (selected.length > 1 || failedCount > 0 || skippedCount > 0) {
        const parts = [`Stitched ${stitched.screenshotCount} screenshots`];
        if (stitched.deduplicatedLines > 0) {
          parts.push(
            `removed ${stitched.deduplicatedLines} overlapping ${stitched.deduplicatedLines === 1 ? "line" : "lines"}`
          );
        }
        if (failedCount > 0) {
          parts.push(`${failedCount} failed`);
        }
        if (skippedCount > 0) {
          parts.push(`capped at ${MAX_SCREENSHOTS}`);
        }
        setStatusNotice(parts.join(" · "));
      }
    } catch {
      if (!controller.signal.aborted) {
        setStatusError("Unable to reach image extraction endpoint.");
      }
    } finally {
      if (uploadAbortRef.current === controller) {
        uploadAbortRef.current = null;
        setBusyLabel(null);
      }
    }
  };

  const handlePdfUpload = async (file: File) => {
    if (busyLabel) return;
    setStatusError(null);
    setStatusNotice(null);
    setBusyLabel("Extracting RFP PDF locally...");
    try {
      const buffer = await file.arrayBuffer();
      const { extractTextFromPdfBuffer } = await import("@/domain/pdf-import");
      const doc = await extractTextFromPdfBuffer(buffer, file.name);
      onInsertTextRef.current(doc.fullText, "replace");
      setStatusNotice(
        `Loaded ${doc.pageCount} ${doc.pageCount === 1 ? "page" : "pages"} locally${doc.truncatedPages ? " (capped at 25 pages)" : ""}`
      );
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : "Could not extract text from PDF."
      );
    } finally {
      setBusyLabel(null);
    }
  };

  const handleDocUpload = async (file: File) => {
    if (busyLabel) return;
    setStatusError(null);
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".zip") || lower.endsWith(".eml")) {
      onOpenChatImport();
      return;
    }
    setBusyLabel("Reading document...");
    try {
      const content = await file.text();
      const cleaned = content.trim().slice(0, 8000);
      if (!cleaned) {
        setStatusError("Selected document appears empty.");
        return;
      }
      onInsertTextRef.current(cleaned, "replace");
    } catch {
      setStatusError("Could not read document file.");
    } finally {
      setBusyLabel(null);
    }
  };

  return (
    <div ref={menuRef} className="relative flex items-center gap-2">
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void handleAudioUpload(f);
        }}
      />
      <input
        ref={imageInputRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = "";
          if (picked.length === 1) {
            setPendingRedactFile(picked[0]);
          } else if (picked.length > 1) {
            void handleImageUploads(picked);
          }
        }}
      />
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void handlePdfUpload(f);
        }}
      />
      <input
        ref={docInputRef}
        type="file"
        accept=".txt,.md,.csv,.json,.eml,.zip"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void handleDocUpload(f);
        }}
      />

      <button
        type="button"
        disabled={Boolean(busyLabel)}
        aria-label={open ? "Close attach menu" : "Attach voice, image, or document"}
        aria-expanded={open}
        onClick={() => {
          setStatusError(null);
          setOpen((v) => !v);
        }}
        className="tactile-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-hairline bg-surface/95 text-ink shadow-xs hover:border-strong focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
      >
        <Plus
          className={`h-4 w-4 transition-transform duration-200 ${
            open ? "rotate-45" : ""
          }`}
          strokeWidth={1.75}
        />
      </button>

      {isDictating && (
        <button
          type="button"
          onClick={toggleDictation}
          className="tactile-btn inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--ev-missing-border)] bg-[var(--ev-missing-bg)] px-3 text-[11px] font-medium text-[var(--ev-missing-ink)]"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-current" />
          <MicOff className="h-3 w-3" strokeWidth={1.75} />
          <span>Stop Listening</span>
        </button>
      )}

      {busyLabel && (
        <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-hairline bg-surface/95 px-3 text-[11px] font-medium text-ink-secondary shadow-xs">
          <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.75} />
          <span>{busyLabel}</span>
        </span>
      )}

      {statusError && (
        <span className="inline-flex max-w-[260px] items-center gap-1.5 rounded-xl border border-[var(--ev-unclear-border)] bg-[var(--ev-unclear-bg)] px-2.5 py-1 text-[10px] leading-tight text-[var(--ev-unclear-ink)] shadow-xs">
          <span className="truncate">{statusError}</span>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setStatusError(null)}
            className="shrink-0 opacity-75 hover:opacity-100"
          >
            <X className="h-3 w-3" strokeWidth={1.75} />
          </button>
        </span>
      )}

      {statusNotice && !statusError && !busyLabel && (
        <span className="inline-flex max-w-[280px] items-center gap-1.5 rounded-xl border border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] px-2.5 py-1 text-[10px] leading-tight text-[var(--ev-confirmed-ink)] shadow-xs">
          <span className="truncate">{statusNotice}</span>
          <button
            type="button"
            aria-label="Dismiss status notice"
            onClick={() => setStatusNotice(null)}
            className="shrink-0 opacity-75 hover:opacity-100"
          >
            <X className="h-3 w-3" strokeWidth={1.75} />
          </button>
        </span>
      )}

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="absolute bottom-11 left-0 z-40 w-64 rounded-2xl border border-hairline/90 bg-surface/95 p-1.5 shadow-[0_18px_50px_-12px_rgba(0,0,0,0.28)] backdrop-blur-2xl [[data-theme=dark]_&]:shadow-[0_20px_56px_-12px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.08)] squircle-card"
          >
            <button
              type="button"
              onClick={toggleDictation}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition hover:bg-subtle"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-hairline bg-subtle/70 text-ink">
                <Mic className="h-3.5 w-3.5" strokeWidth={1.6} />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-medium text-ink">
                  Voice Dictation
                </span>
                <span className="block text-[10px] text-ink-muted">
                  Live microphone, zero API key
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                audioInputRef.current?.click();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition hover:bg-subtle"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-hairline bg-subtle/70 text-ink">
                <AudioLines className="h-3.5 w-3.5" strokeWidth={1.6} />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-medium text-ink">
                  Audio / Voice Note
                </span>
                <span className="block text-[10px] text-ink-muted">
                  .mp3, .wav, .m4a, .ogg via Whisper
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                imageInputRef.current?.click();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition hover:bg-subtle"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-hairline bg-subtle/70 text-ink">
                <ImagePlus className="h-3.5 w-3.5" strokeWidth={1.6} />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-medium text-ink">
                  Screenshots (1 to 6)
                </span>
                <span className="block text-[10px] text-ink-muted">
                  Multi-image OCR with overlap stitching
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                pdfInputRef.current?.click();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition hover:bg-subtle"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-hairline bg-subtle/70 text-ink">
                <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={1.6} />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-medium text-ink">
                  Multi-Page RFP PDF
                </span>
                <span className="block text-[10px] text-ink-muted">
                  Local browser extraction, page-anchored
                </span>
              </span>
            </button>

            <div className="my-1 border-t border-hairline/80" />

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenChatImport();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition hover:bg-subtle"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-hairline bg-subtle/70 text-ink">
                <FileText className="h-3.5 w-3.5" strokeWidth={1.6} />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-medium text-ink">
                  Chat Export / Document
                </span>
                <span className="block text-[10px] text-ink-muted">
                  .pdf, .zip, .txt, .md, .eml, .json locally
                </span>
              </span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {pendingRedactFile && (
        <ScreenshotRedactionModal
          file={pendingRedactFile}
          onCancel={() => setPendingRedactFile(null)}
          onConfirm={(redactedFile) => {
            setPendingRedactFile(null);
            void handleImageUploads([redactedFile]);
          }}
        />
      )}
    </div>
  );
}
