"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Archive, Check, FileUp, Users, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  type ParsedChatThread,
  compileChatThreadToBriefInput,
  parseChatArchiveBuffer,
} from "@/domain/chat-import";

interface ChatImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImportText: (text: string) => void;
}

export function ChatImportDialog({
  open,
  onOpenChange,
  onImportText,
}: ChatImportDialogProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [thread, setThread] = useState<ParsedChatThread | null>(null);
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>(
    []
  );
  const [maxMessages, setMaxMessages] = useState<number>(50);
  const [error, setError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);

  const handleFile = async (file: File) => {
    setParsing(true);
    setError(null);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = await parseChatArchiveBuffer(buffer, file.name);
      setThread(parsed);
      setSelectedParticipants(parsed.participants);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not parse chat archive."
      );
      setThread(null);
    } finally {
      setParsing(false);
    }
  };

  const compiledPreview = useMemo(() => {
    if (!thread) return null;
    return compileChatThreadToBriefInput(thread, {
      participants: selectedParticipants,
      maxMessages,
      maxChars: 8000,
    });
  }, [thread, selectedParticipants, maxMessages]);

  const toggleParticipant = (sender: string) => {
    setSelectedParticipants((prev) =>
      prev.includes(sender)
        ? prev.filter((p) => p !== sender)
        : [...prev, sender]
    );
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/35 backdrop-blur-xs" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[88vh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-hairline bg-surface p-6 text-ink squircle-card focus:outline-none">
          <div className="flex items-start justify-between gap-4 border-b border-hairline pb-4">
            <div>
              <Dialog.Title className="flex items-center gap-2 text-base font-semibold text-ink">
                <Archive className="h-4 w-4 text-ink-secondary" strokeWidth={1.5} />
                Import Exported Chat (.zip / .txt / .eml / .json)
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-ink-secondary">
                Unpacked 100% locally in your browser. Filter participants and recent messages before auditing.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close import dialog"
                className="tactile-btn rounded-lg p-1 text-ink-secondary hover:bg-subtle hover:text-ink"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </Dialog.Close>
          </div>

          <div className="mt-5 space-y-4">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const dropped = e.dataTransfer.files[0];
                if (dropped) void handleFile(dropped);
              }}
              className="flex flex-col items-center justify-center rounded-xl border border-dashed border-strong bg-subtle/50 p-6 text-center"
            >
              <FileUp className="h-6 w-6 text-ink-secondary" strokeWidth={1.5} />
              <p className="mt-2 text-xs font-medium text-ink">
                Drop a WhatsApp <code className="font-mono">.zip</code> or{" "}
                <code className="font-mono">.txt</code> export here
              </p>
              <p className="mt-1 text-[11px] text-ink-muted">
                Supports WhatsApp iOS &amp; Android exports, .eml emails, and JSON transcripts
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".zip,.txt,.eml,.json"
                className="hidden"
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  if (picked) void handleFile(picked);
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={parsing}
                className="tactile-btn mt-3 rounded-lg border border-strong bg-surface px-3.5 py-1.5 text-xs font-medium text-ink hover:border-ink-muted"
              >
                {parsing ? "Unpacking archive..." : "Choose File"}
              </button>
            </div>

            {error && (
              <div className="rounded-lg border border-[var(--ev-missing-border)] bg-[var(--ev-missing-bg)] p-3 text-xs text-[var(--ev-missing-ink)]">
                {error}
              </div>
            )}

            {thread && compiledPreview && (
              <div className="space-y-4 rounded-xl border border-hairline bg-subtle/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-ink">
                    {thread.sourceName}{" "}
                    <span className="ml-1 rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] uppercase text-ink-secondary">
                      {thread.format}
                    </span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
                    {thread.messages.length} msgs · {compiledPreview.text.length}/8000 chars
                  </span>
                </div>

                {thread.participants.length > 1 && (
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-secondary">
                      <Users className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Include Senders:</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {thread.participants.map((sender) => {
                        const active = selectedParticipants.includes(sender);
                        return (
                          <button
                            key={sender}
                            type="button"
                            onClick={() => toggleParticipant(sender)}
                            className={`tactile-btn rounded-md border px-2.5 py-1 text-xs font-medium ${
                              active
                                ? "border-accent bg-accent text-accent-ink"
                                : "border-hairline bg-surface text-ink-secondary hover:border-strong"
                            }`}
                          >
                            {sender}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="chat-window-select"
                    className="text-xs text-ink-secondary"
                  >
                    Recent message window
                  </label>
                  <select
                    id="chat-window-select"
                    value={maxMessages}
                    onChange={(e) => setMaxMessages(Number(e.target.value))}
                    className="rounded-lg border border-hairline bg-surface px-2.5 py-1 text-xs text-ink"
                  >
                    <option value={25}>Last 25 messages</option>
                    <option value={50}>Last 50 messages</option>
                    <option value={100}>Last 100 messages</option>
                  </select>
                </div>

                {(thread.omittedMediaCount > 0 ||
                  thread.mediaAttachments.length > 0) && (
                  <p className="text-[11px] text-ink-muted">
                    Skipped {thread.omittedMediaCount} omitted media notices and{" "}
                    {thread.mediaAttachments.length} binary attachments in archive.
                  </p>
                )}

                <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg border border-hairline bg-surface p-3 font-mono text-[11px] leading-relaxed text-ink">
                  {compiledPreview.text || "No messages match the selected filter."}
                </pre>
              </div>
            )}
          </div>

          <div className="mt-6 flex justify-end gap-2 border-t border-hairline pt-4">
            <Dialog.Close asChild>
              <button
                type="button"
                className="tactile-btn rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary hover:bg-subtle"
              >
                Cancel
              </button>
            </Dialog.Close>
            <button
              type="button"
              disabled={!compiledPreview || !compiledPreview.text}
              onClick={() => {
                if (compiledPreview?.text) {
                  onImportText(compiledPreview.text);
                  onOpenChange(false);
                }
              }}
              className="tactile-btn inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-accent-ink hover:opacity-90 disabled:opacity-45"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
              Load into Scope Lens
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
