"use client";

import { useEffect, useState } from "react";

export type DetectedBrowser = "edge" | "firefox" | "opera" | "chromium" | "other";

export function useBrowserDetect(): DetectedBrowser {
  const [browser, setBrowser] = useState<DetectedBrowser>("other");

  useEffect(() => {
    const ua = navigator.userAgent;
    let detected: DetectedBrowser = "other";

    if (/Edg\//.test(ua) || /EdgiOS\//.test(ua) || /EdgA\//.test(ua)) {
      detected = "edge";
    } else if (/OPR\//.test(ua) || /Opera\//.test(ua)) {
      detected = "opera";
    } else if (/Firefox\//.test(ua) || /FxiOS\//.test(ua)) {
      detected = "firefox";
    } else if (
      /Chrome\//.test(ua) ||
      /CriOS\//.test(ua) ||
      /Chromium\//.test(ua) ||
      /Brave\//.test(ua) ||
      /Vivaldi\//.test(ua)
    ) {
      detected = "chromium";
    }

    queueMicrotask(() => setBrowser(detected));
  }, []);

  return browser;
}
