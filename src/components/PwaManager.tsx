"use client";

import { Download, WifiOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function PwaManager() {
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const promptingRef = useRef(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Ignore registration errors in restricted contexts
      });
    }

    const updateOnline = () => setIsOffline(!navigator.onLine);
    queueMicrotask(updateOnline);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  if (!installPrompt && !isOffline) return null;

  return (
    <div className="no-print flex items-center gap-2">
      {isOffline && (
        <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--ev-unclear-border)] bg-[var(--ev-unclear-bg)] px-2.5 text-[11px] font-medium text-[var(--ev-unclear-ink)]">
          <WifiOff className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>Offline Engine</span>
        </span>
      )}
      {installPrompt && (
        <button
          type="button"
          onClick={async () => {
            if (promptingRef.current) return;
            promptingRef.current = true;
            try {
              await installPrompt.prompt();
              await installPrompt.userChoice;
            } catch {
              // Ignore browser prompt rejections
            } finally {
              promptingRef.current = false;
              setInstallPrompt(null);
            }
          }}
          className="tactile-btn inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-lg border border-hairline bg-surface/90 text-xs font-medium text-ink hover:border-strong sm:w-auto sm:px-3 focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Download className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.5} />
          <span className="hidden sm:inline">Install App</span>
        </button>
      )}
    </div>
  );
}
