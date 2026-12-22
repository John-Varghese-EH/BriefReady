"use client";

import { useCallback, useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface NavigatorWithPwa extends Navigator {
  standalone?: boolean;
  getInstalledRelatedApps?: () => Promise<Array<{ platform?: string; id?: string }>>;
}

const INSTALLED_STORAGE_KEY = "briefready:pwa-installed:v1";

export type PwaInstallStatus = "unsupported" | "installable" | "installed";

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [status, setStatus] = useState<PwaInstallStatus>("unsupported");
  const [isPrompting, setIsPrompting] = useState(false);

  useEffect(() => {
    const checkStandalone = () => {
      const nav = window.navigator as NavigatorWithPwa;
      return (
        window.matchMedia("(display-mode: standalone)").matches ||
        nav.standalone === true
      );
    };

    const readInstalledFlag = () => {
      try {
        return window.localStorage.getItem(INSTALLED_STORAGE_KEY) === "1";
      } catch {
        return false;
      }
    };

    const writeInstalledFlag = () => {
      try {
        window.localStorage.setItem(INSTALLED_STORAGE_KEY, "1");
      } catch {
        // Ignore storage write errors
      }
    };

    const clearInstalledFlag = () => {
      try {
        window.localStorage.removeItem(INSTALLED_STORAGE_KEY);
      } catch {
        // Ignore storage removal errors
      }
    };

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Ignore registration errors in restricted contexts
      });
    }

    if (checkStandalone()) {
      writeInstalledFlag();
      queueMicrotask(() => setStatus("installed"));
      return;
    }

    if (readInstalledFlag()) {
      queueMicrotask(() => setStatus("installed"));
    }

    const nav = window.navigator as NavigatorWithPwa;
    if (typeof nav.getInstalledRelatedApps === "function") {
      nav
        .getInstalledRelatedApps()
        .then((apps) => {
          if (apps.length > 0) {
            writeInstalledFlag();
            setStatus("installed");
          }
        })
        .catch(() => {
          // Ignore unsupported platform errors
        });
    }

    const media = window.matchMedia("(display-mode: standalone)");
    const onDisplayChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        writeInstalledFlag();
        setStatus("installed");
        setDeferredPrompt(null);
      }
    };

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      clearInstalledFlag();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      setStatus("installable");
    };

    const onAppInstalled = () => {
      writeInstalledFlag();
      setDeferredPrompt(null);
      setStatus("installed");
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    media.addEventListener("change", onDisplayChange);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
      media.removeEventListener("change", onDisplayChange);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredPrompt) return;
    setIsPrompting(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        try {
          window.localStorage.setItem(INSTALLED_STORAGE_KEY, "1");
        } catch {
          // Ignore storage write errors
        }
        setStatus("installed");
      }
      setDeferredPrompt(null);
      setStatus((prev) => (prev === "installed" ? "installed" : "unsupported"));
    } finally {
      setIsPrompting(false);
    }
  }, [deferredPrompt]);

  return { status, isPrompting, promptInstall };
}
