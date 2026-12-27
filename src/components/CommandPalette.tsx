"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { CornerDownLeft, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

export interface PaletteCommand {
  id: string;
  label: string;
  section: string;
  keywords?: string;
  shortcut?: string;
  disabled?: boolean;
  onSelect: () => void;
}

export function filterPaletteCommands(
  commands: PaletteCommand[],
  query: string
): PaletteCommand[] {
  const q = query.trim().toLowerCase();
  const active = commands.filter((c) => !c.disabled);
  if (!q) return active;
  const tokens = q.split(/\s+/).filter(Boolean);
  return active.filter((cmd) => {
    const haystack =
      `${cmd.label} ${cmd.section} ${cmd.keywords ?? ""}`.toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commands: PaletteCommand[];
}

export function CommandPalette({
  open,
  onOpenChange,
  commands,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(
    () => filterPaletteCommands(commands, query),
    [commands, query]
  );

  const boundedIndex =
    filtered.length === 0 ? 0 : Math.min(activeIndex, filtered.length - 1);

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  const execute = (cmd: PaletteCommand | undefined) => {
    if (!cmd) return;
    onOpenChange(false);
    setQuery("");
    setActiveIndex(0);
    cmd.onSelect();
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setQuery("");
          setActiveIndex(0);
        }
        onOpenChange(next);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-[16vh] z-50 w-[min(92vw,540px)] -translate-x-1/2 overflow-hidden rounded-2xl border border-hairline/90 bg-surface/95 text-ink shadow-[0_24px_70px_-16px_rgba(0,0,0,0.38)] backdrop-blur-2xl squircle-card focus:outline-none">
          <Dialog.Title className="sr-only">Command Palette</Dialog.Title>
          <Dialog.Description className="sr-only">
            Search and run workspace actions with your keyboard.
          </Dialog.Description>

          <div className="flex items-center gap-2.5 border-b border-hairline px-3.5 py-2.5">
            <Search className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.75} />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActiveIndex((prev) =>
                    filtered.length ? (prev + 1) % filtered.length : 0
                  );
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActiveIndex((prev) =>
                    filtered.length
                      ? (prev - 1 + filtered.length) % filtered.length
                      : 0
                  );
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  execute(filtered[boundedIndex]);
                }
              }}
              placeholder="Type a command or search workspace actions..."
              className="w-full bg-transparent text-xs text-ink placeholder:text-ink-muted focus:outline-none sm:text-[13px]"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  setActiveIndex(0);
                  inputRef.current?.focus();
                }}
                className="rounded-md p-1 text-ink-muted hover:bg-subtle hover:text-ink"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            )}
            <kbd className="hidden rounded border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-muted sm:inline-block">
              ESC
            </kbd>
          </div>

          <div className="max-h-[52vh] overflow-y-auto p-1.5">
            {filtered.length === 0 ? (
              <div className="px-3 py-8 text-center text-xs text-ink-muted">
                No matching commands for &ldquo;{query}&rdquo;.
              </div>
            ) : (
              filtered.map((cmd, idx) => {
                const isSelected = idx === boundedIndex;
                const prevSection = idx > 0 ? filtered[idx - 1].section : null;
                const showSection = cmd.section !== prevSection;
                return (
                  <div key={cmd.id}>
                    {showSection && (
                      <div className="px-2.5 pb-1 pt-2 font-mono text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                        {cmd.section}
                      </div>
                    )}
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => execute(cmd)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition ${
                        isSelected
                          ? "bg-accent text-accent-ink"
                          : "text-ink hover:bg-subtle"
                      }`}
                    >
                      <span className="truncate font-medium">{cmd.label}</span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {cmd.shortcut && (
                          <kbd
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                              isSelected
                                ? "bg-accent-ink/15 text-accent-ink"
                                : "border border-hairline bg-subtle text-ink-muted"
                            }`}
                          >
                            {cmd.shortcut}
                          </kbd>
                        )}
                        {isSelected && (
                          <CornerDownLeft className="h-3 w-3 opacity-80" strokeWidth={1.75} />
                        )}
                      </span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
