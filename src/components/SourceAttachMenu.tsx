"use client";

import {
  AudioLines,
  FileText,
  ImagePlus,
  Loader2,
  Mic,
  MicOff,
  Plus,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { ByokSettings } from "@/domain/preferences";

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

  const menuRef = useRef<HTMLDivElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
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
    setBusyLabel("Transcribing audio...");
    uploadAbortRef.current?.abort();
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    try {
      const form = new FormData();
      form.append("file", file);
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
      onInsertTextRef.current(data.text, "append");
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

  const handleImageUpload = async (file: File) => {
    if (busyLabel) return;
    setStatusError(null);
    setBusyLabel("Reading screenshot...");
    uploadAbortRef.current?.abort();
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    try {
      const form = new FormData();
      form.append("file", file);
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
        setStatusError(data.error || "Could not extract text from image.");
        return;
      }
      onInsertTextRef.current(data.text, "append");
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
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void handleImageUpload(f);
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
                  Screenshot / Image
                </span>
                <span className="block text-[10px] text-ink-muted">
                  Extract chat text with Gemini Vision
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
                  .zip, .txt, .md, .eml, .json locally
                </span>
              </span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
