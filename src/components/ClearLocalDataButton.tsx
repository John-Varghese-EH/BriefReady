"use client";

import { AlertTriangle, Check, Trash2 } from "lucide-react";
import { useState } from "react";
import { clearDraftsCoordinated } from "@/domain/draft-storage";

const EXTRA_BRIEFREADY_STORAGE_KEYS = [
  "briefready:prefs:v1",
  "briefready:byok:v1",
  "briefready:theme:v1",
];

export function ClearLocalDataButton() {
  const [status, setStatus] = useState<"idle" | "clearing" | "cleared" | "error">(
    "idle"
  );

  const handleClear = async () => {
    setStatus("clearing");
    try {
      await clearDraftsCoordinated({
        extraKeysToRemove: EXTRA_BRIEFREADY_STORAGE_KEYS,
      });
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.startsWith("briefready-"))
            .map((k) => caches.delete(k))
        );
      }
      setStatus("cleared");
      setTimeout(() => setStatus("idle"), 3000);
    } catch {
      setStatus("error");
      setTimeout(() => setStatus("idle"), 4000);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClear}
      disabled={status === "clearing"}
      className="tactile-btn inline-flex items-center gap-2 rounded-xl border border-[var(--ev-missing-border)] bg-[var(--ev-missing-bg)] px-4 py-2 text-xs font-medium text-[var(--ev-missing-ink)] hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
    >
      {status === "cleared" ? (
        <>
          <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>All local BriefReady data cleared</span>
        </>
      ) : status === "error" ? (
        <>
          <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>Could not clear browser storage</span>
        </>
      ) : (
        <>
          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>
            {status === "clearing"
              ? "Clearing Local Data..."
              : "Clear All Local Browser Data"}
          </span>
        </>
      )}
    </button>
  );
}
