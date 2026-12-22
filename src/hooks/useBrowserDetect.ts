"use client";

import { useEffect, useState } from "react";

export type DetectedBrowser =
  | "edge"
  | "firefox"
  | "opera"
  | "brave"
  | "chromium"
  | "other";

interface NavigatorWithBrave extends Navigator {
  brave?: {
    isBrave?: () => Promise<boolean>;
  };
}

export function useBrowserDetect(): DetectedBrowser {
  const [browser, setBrowser] = useState<DetectedBrowser>("other");

  useEffect(() => {
    let active = true;
    const ua = navigator.userAgent;

    const resolveBrowser = async () => {
      let detected: DetectedBrowser = "other";

      if (/Edg\//.test(ua) || /EdgiOS\//.test(ua) || /EdgA\//.test(ua)) {
        detected = "edge";
      } else if (/OPR\//.test(ua) || /Opera\//.test(ua)) {
        detected = "opera";
      } else if (/Firefox\//.test(ua) || /FxiOS\//.test(ua)) {
        detected = "firefox";
      } else {
        const nav = navigator as NavigatorWithBrave;
        let isBrave = /Brave\//.test(ua);
        if (!isBrave && typeof nav.brave?.isBrave === "function") {
          try {
            isBrave = Boolean(await nav.brave.isBrave());
          } catch {
            isBrave = false;
          }
        }
        if (isBrave) {
          detected = "brave";
        } else if (
          /Chrome\//.test(ua) ||
          /CriOS\//.test(ua) ||
          /Chromium\//.test(ua) ||
          /Vivaldi\//.test(ua)
        ) {
          detected = "chromium";
        }
      }

      if (active) {
        setBrowser(detected);
      }
    };

    void resolveBrowser();
    return () => {
      active = false;
    };
  }, []);

  return browser;
}
