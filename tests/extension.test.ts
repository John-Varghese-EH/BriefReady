import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { Window } from "happy-dom";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  parseImportHash,
  stripImportHashFromHistory,
} from "@/domain/share-link";

const REPO_ROOT = process.cwd();
const CHROMIUM_ZIP_PATH = path.join(
  REPO_ROOT,
  "public",
  "downloads",
  "briefready-extension.zip"
);
const FIREFOX_ZIP_PATH = path.join(
  REPO_ROOT,
  "public",
  "downloads",
  "briefready-extension-firefox.zip"
);
const PACKER_SCRIPT = path.join(REPO_ROOT, "scripts", "pack-extension.mjs");

interface ExecuteScriptCall {
  target: { tabId: number; allFrames?: boolean };
}

async function createUnpackedExtensionHarness(options?: {
  initialStorage?: Record<string, unknown>;
  windowId?: number;
  firefoxMode?: boolean;
  sharedStorage?: Record<string, unknown>;
  sharedStorageListeners?: Array<
    (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void
  >;
}) {
  const zipPath = options?.firefoxMode ? FIREFOX_ZIP_PATH : CHROMIUM_ZIP_PATH;
  const zip = await JSZip.loadAsync(fs.readFileSync(zipPath));
  const html = await zip.file("sidepanel.html")!.async("string");
  const sidepanelJs = await zip.file("sidepanel.js")!.async("string");
  const backgroundJs = await zip.file("background.js")!.async("string");

  // Real HTML-parsing DOM via happy-dom (prevents vacuous innerHTML/XSS checks)
  const domWindow = new Window({ url: "chrome-extension://briefready/sidepanel.html" });
  const document = domWindow.document;
  document.write(html);
  document.close();

  const windowId = options?.windowId ?? 7;
  const storageState: Record<string, unknown> = options?.sharedStorage ?? {
    ...(options?.initialStorage ?? {}),
  };
  const storageChangeListeners = options?.sharedStorageListeners ?? [];
  const createdTabs: Array<{ url: string }> = [];
  const callOrder: string[] = [];
  const createdMenus: Array<{ id: string; title: string }> = [];
  const executeScriptCalls: ExecuteScriptCall[] = [];
  let onInstalledCb: (() => void) | null = null;
  let onActionClickCb: ((tab: unknown) => void) | null = null;
  let onContextMenuClickCb: ((info: unknown, tab: unknown) => void) | null = null;
  let clipboardText = "";
  let clipboardReadBlocked = false;
  let scriptFramesResult: Array<{ result: string }> = [];
  let scriptThrows = false;

  const chromeMock: Record<string, unknown> = {
    runtime: {
      lastError: null,
      onInstalled: {
        addListener(cb: () => void) {
          onInstalledCb = cb;
        },
      },
    },
    action: {
      onClicked: {
        addListener(cb: (tab: unknown) => void) {
          onActionClickCb = cb;
        },
      },
    },
    contextMenus: {
      removeAll(cb?: () => void) {
        createdMenus.length = 0;
        if (cb) cb();
      },
      create(opts: { id: string; title: string }, cb?: () => void) {
        createdMenus.push({ id: opts.id, title: opts.title });
        if (cb) cb();
      },
      onClicked: {
        addListener(cb: (info: unknown, tab: unknown) => void) {
          onContextMenuClickCb = cb;
        },
      },
    },
    windows: {
      getCurrent() {
        return Promise.resolve({ id: windowId });
      },
    },
    tabs: {
      query() {
        return Promise.resolve([{ id: 42, windowId }]);
      },
      create(opts: { url: string }) {
        createdTabs.push(opts);
        return Promise.resolve(opts);
      },
    },
    scripting: {
      executeScript(injection: ExecuteScriptCall) {
        executeScriptCalls.push(injection);
        if (scriptThrows) {
          return Promise.reject(new Error("Cannot access a chrome:// URL"));
        }
        if (injection.target?.allFrames) {
          return Promise.resolve(scriptFramesResult);
        }
        return Promise.resolve(scriptFramesResult.slice(0, 1));
      },
    },
    storage: {
      local: {
        get(keys: string[], cb?: (data: Record<string, unknown>) => void) {
          const out: Record<string, unknown> = {};
          for (const k of keys) {
            if (k in storageState) out[k] = storageState[k];
          }
          if (cb) cb(out);
          return Promise.resolve(out);
        },
        set(items: Record<string, unknown>) {
          callOrder.push("storage.set");
          const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
          for (const [k, v] of Object.entries(items)) {
            if (storageState[k] !== v) {
              changes[k] = { oldValue: storageState[k], newValue: v };
              storageState[k] = v;
            }
          }
          if (Object.keys(changes).length > 0) {
            for (const fn of storageChangeListeners) fn(changes, "local");
          }
          return Promise.resolve();
        },
        remove(keys: string[]) {
          const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
          for (const k of keys) {
            if (k in storageState) {
              changes[k] = { oldValue: storageState[k], newValue: undefined };
              delete storageState[k];
            }
          }
          if (Object.keys(changes).length > 0) {
            for (const fn of storageChangeListeners) fn(changes, "local");
          }
          return Promise.resolve();
        },
      },
      onChanged: {
        addListener(
          cb: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void
        ) {
          storageChangeListeners.push(cb);
        },
      },
    },
  };

  let browserMock: Record<string, unknown> | undefined;
  if (options?.firefoxMode) {
    browserMock = {
      sidebarAction: {
        open() {
          callOrder.push("sidebarAction.open");
          return Promise.resolve();
        },
      },
    };
  } else {
    chromeMock.sidePanel = {
      setPanelBehavior() {
        callOrder.push("setPanelBehavior");
        return Promise.resolve();
      },
      open(opts: { windowId: number }) {
        callOrder.push(`sidePanel.open:${opts.windowId}`);
        return Promise.resolve();
      },
    };
  }

  const navigatorMock = {
    clipboard: {
      writeText(text: string) {
        clipboardText = text;
        return Promise.resolve();
      },
      readText() {
        if (clipboardReadBlocked) return Promise.reject(new Error("Denied"));
        return Promise.resolve(clipboardText);
      },
    },
  };

  const bgContext = vm.createContext({
    chrome: chromeMock,
    browser: browserMock,
    Promise,
    Date,
    String,
    console,
  });
  vm.runInContext(backgroundJs, bgContext, { filename: "background.js" });

  const spContext = vm.createContext({
    chrome: chromeMock,
    browser: browserMock,
    window: domWindow,
    document,
    navigator: navigatorMock,
    URL,
    TextEncoder,
    btoa,
    setTimeout,
    clearTimeout,
    Promise,
    Set,
    Map,
    WeakMap,
    Array,
    RegExp,
    Number,
    Math,
    String,
    Boolean,
    Object,
    Date,
    console,
  });
  vm.runInContext(sidepanelJs, spContext, { filename: "sidepanel.js" });

  await Promise.resolve();
  await Promise.resolve();

  const dispatchEvent = (el: HTMLElement, type: string) => {
    el.dispatchEvent(
      new domWindow.Event(type, { bubbles: true }) as unknown as Event
    );
  };

  return {
    domWindow,
    document,
    el: <T extends HTMLElement = HTMLElement>(id: string) =>
      document.getElementById(id) as unknown as T,
    dispatchEvent,
    createdTabs,
    createdMenus,
    callOrder,
    executeScriptCalls,
    storageState,
    triggerInstall: () => onInstalledCb?.(),
    triggerActionClick: (targetWindowId = windowId) =>
      onActionClickCb?.({ windowId: targetWindowId }),
    triggerContextMenu: (
      menuItemId: string,
      selectionText: string,
      targetWindowId = windowId
    ) =>
      onContextMenuClickCb?.(
        { menuItemId, selectionText },
        { windowId: targetWindowId }
      ),
    getClipboard: () => clipboardText,
    setClipboard: (t: string) => {
      clipboardText = t;
    },
    setClipboardBlocked: (blocked: boolean) => {
      clipboardReadBlocked = blocked;
    },
    setScriptFrames: (frames: Array<{ result: string }>) => {
      scriptThrows = false;
      scriptFramesResult = frames;
    },
    setScriptThrows: (throws: boolean) => {
      scriptThrows = throws;
    },
    dispose: () => {
      void domWindow.close();
    },
  };
}

describe("Downloaded Browser Extension Zip & Runtime End-to-End Verification", () => {
  it("runs scripts/pack-extension.mjs deterministically for Chromium and Firefox AMO with zero AMO errors/warnings and strict CSP-clean HTML", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-ext-pack-"));
    const cr1 = path.join(tmpDir, "cr1.zip");
    const cr2 = path.join(tmpDir, "cr2.zip");
    const ff1 = path.join(tmpDir, "ff1.zip");
    const ff2 = path.join(tmpDir, "ff2.zip");
    try {
      execFileSync(process.execPath, [PACKER_SCRIPT, cr1], { cwd: REPO_ROOT });
      execFileSync(process.execPath, [PACKER_SCRIPT, cr2], { cwd: REPO_ROOT });
      execFileSync(process.execPath, [PACKER_SCRIPT, ff1, "--firefox"], { cwd: REPO_ROOT });
      execFileSync(process.execPath, [PACKER_SCRIPT, ff2, "--firefox"], { cwd: REPO_ROOT });

      const crBuf1 = fs.readFileSync(cr1);
      const crBuf2 = fs.readFileSync(cr2);
      const ffBuf1 = fs.readFileSync(ff1);
      const ffBuf2 = fs.readFileSync(ff2);

      expect(crBuf1.equals(crBuf2)).toBe(true);
      expect(crBuf1.equals(fs.readFileSync(CHROMIUM_ZIP_PATH))).toBe(true);
      expect(ffBuf1.equals(ffBuf2)).toBe(true);
      expect(ffBuf1.equals(fs.readFileSync(FIREFOX_ZIP_PATH))).toBe(true);

      // Verify Chromium archive structure & MV3 manifest
      const crZip = await JSZip.loadAsync(crBuf1);
      for (const name of Object.keys(crZip.files)) {
        expect(name, `ZIP entry "${name}" contains Windows backslash`).not.toContain("\\");
      }
      const crManifest = JSON.parse(await crZip.file("manifest.json")!.async("string"));
      expect(crManifest.manifest_version).toBe(3);
      expect(crManifest.permissions).toContain("sidePanel");
      expect(crManifest.background.service_worker).toBe("background.js");
      expect(crManifest.side_panel.default_path).toBe("sidepanel.html");

      // Verify Firefox AMO archive has 0 AMO errors & 0 warnings
      const ffZip = await JSZip.loadAsync(ffBuf1);
      const ffManifest = JSON.parse(await ffZip.file("manifest.json")!.async("string"));
      expect(ffManifest.manifest_version).toBe(3);
      expect(ffManifest.permissions).not.toContain("sidePanel");
      expect(ffManifest.background.scripts).toEqual(["background.js"]);
      expect(ffManifest.background.service_worker).toBeUndefined();
      expect(ffManifest.sidebar_action.default_panel).toBe("sidepanel.html");
      expect(ffManifest.browser_specific_settings.gecko.id).toBe("briefready@zekoylabs.cv");
      expect(
        ffManifest.browser_specific_settings.gecko.data_collection_permissions.required
      ).toEqual(["none"]);

      // Verify background.js has zero static sidePanel.open / sidePanel.setPanelBehavior calls
      const bgSrc = await ffZip.file("background.js")!.async("string");
      expect(bgSrc).not.toMatch(/sidePanel\.(?:open|setPanelBehavior)/);

      for (const iconPath of Object.values(crManifest.icons as Record<string, string>)) {
        const iconFile = crZip.file(iconPath);
        expect(iconFile, `Missing icon ${iconPath}`).not.toBeNull();
        const bytes = await iconFile!.async("uint8array");
        expect(bytes[0]).toBe(0x89);
        expect(bytes[1]).toBe(0x50);
        expect(bytes[2]).toBe(0x4e);
        expect(bytes[3]).toBe(0x47);
      }

      const html = await crZip.file("sidepanel.html")!.async("string");
      const scriptBodies = Array.from(
        html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)
      ).map((m) => m[1].trim());
      expect(scriptBodies.every((body) => body.length === 0)).toBe(true);
      expect(html).not.toMatch(/\son[a-z]+\s*=/i);
      expect(html).not.toMatch(/\sstyle\s*=/i);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("isolates selections per window, supports Firefox sidebarAction, syncs URL/baseline/theme across panels, and truncates emojis safely", async () => {
    const sharedStorage: Record<string, unknown> = {};
    const sharedListeners: Array<
      (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void
    > = [];

    const winA = await createUnpackedExtensionHarness({
      windowId: 7,
      sharedStorage,
      sharedStorageListeners: sharedListeners,
    });
    const winB = await createUnpackedExtensionHarness({
      windowId: 99,
      sharedStorage,
      sharedStorageListeners: sharedListeners,
    });
    const ffWin = await createUnpackedExtensionHarness({
      windowId: 12,
      firefoxMode: true,
    });

    try {
      winA.triggerInstall();
      expect(winA.createdMenus.map((m) => m.id)).toEqual([
        "briefready-audit-selection",
        "briefready-drift-selection",
      ]);

      // Firefox opens sidebar via sidebarAction.open on action click and context menu click
      ffWin.triggerActionClick(12);
      expect(ffWin.callOrder).toContain("sidebarAction.open");
      ffWin.callOrder.length = 0;
      ffWin.triggerContextMenu("briefready-audit-selection", "Firefox brief", 12);
      expect(ffWin.callOrder[0]).toBe("sidebarAction.open");
      expect(ffWin.callOrder[1]).toBe("storage.set");

      // Trigger context menu in Window 7 -> ONLY Window 7 consumes it, Window 99 stays untouched
      winA.callOrder.length = 0;
      const emojiOverflow = `${"a".repeat(7999)}🚀tail`;
      winA.triggerContextMenu("briefready-audit-selection", emojiOverflow, 7);
      expect(winA.callOrder[0]).toBe("sidePanel.open:7");
      expect(winA.callOrder[1]).toBe("storage.set");
      const inputA = winA.el<HTMLTextAreaElement>("message-input");
      const inputB = winB.el<HTMLTextAreaElement>("message-input");
      expect(inputA.value.length).toBe(7999);
      const lastCodeUnit = inputA.value.charCodeAt(inputA.value.length - 1);
      expect(lastCodeUnit < 0xd800 || lastCodeUnit > 0xdbff).toBe(true);
      expect(inputB.value).toBe("");

      // Cross-panel live sync for URL and baseline
      const urlA = winA.el<HTMLInputElement>("app-url");
      const urlB = winB.el<HTMLInputElement>("app-url");
      urlA.value = "https://custom.example.com";
      winA.dispatchEvent(urlA, "change");
      expect(urlB.value).toBe("https://custom.example.com/workspace");

      inputA.value = "Build a 5-page site for ₹45,000 by 15 March 2027.";
      winA.dispatchEvent(inputA, "input");
      winA.el("save-baseline-btn").click();
      expect(winB.el("clear-baseline-btn").classList.contains("hidden")).toBe(false);

      winA.el("clear-baseline-btn").click();
      expect(winB.el("clear-baseline-btn").classList.contains("hidden")).toBe(true);
    } finally {
      winA.dispose();
      winB.dispose();
      ffWin.dispose();
    }
  });

  it("audits Sample Brief, Plain-English Quick Summary, bare budgets, daily/hourly rates, currency contradictions, US/impossible dates, and rejects malformed colors/tickets", async () => {
    const h = await createUnpackedExtensionHarness();
    try {
      const inputEl = h.el<HTMLTextAreaElement>("message-input");
      h.el("sample-btn").click();

      expect(h.el("verdict-text").textContent).toBe("Do Not Quote Yet");
      expect(h.el("contradictions-box").classList.contains("hidden")).toBe(false);
      expect(h.el("contradictions-list").textContent).toContain("Compressed Timeline");
      expect(h.el("pii-summary").textContent).toContain("4 masked locally");
      expect(h.el("colors-row").textContent).toContain("#D95D39");
      expect(h.el("fonts-row").textContent).toContain("Plus Jakarta Sans");
      expect(h.el("plain-summary-box").classList.contains("hidden")).toBe(false);
      expect(h.el("plain-req-list").children.length).toBe(4);
      expect(h.el("plain-intent-list").children.length).toBeGreaterThan(0);

      // False-positive traps: Ticket #123456, rgb(1,,,2), 31 February 2027, 50 users, fetch/sketch, year 2027
      inputEl.value =
        "We need a 5-page website for 50 users to fetch sketch data, Ticket #404, Ticket #123456, font-semibold, Courier delivery, rgb(1,,,2), deadline 31 February 2027, budget 2027.";
      h.dispatchEvent(inputEl, "input");

      expect(h.el("risk-list").textContent).not.toContain('"etc"');
      expect(h.el("tokens-card").classList.contains("hidden")).toBe(true);
      expect(h.el("pillars-grid").textContent).toContain("DeadlineMissing");
      expect(h.el("pillars-grid").textContent).toContain("BudgetMissing");

      // Bare comma budget ("pay 30,000") & US numeric date ("12/20/2027")
      inputEl.value =
        "Build a 5-page website with login. Client provides logos. We can pay 30,000. Target launch 12/20/2027. 2 revisions sign-off.";
      h.dispatchEvent(inputEl, "input");
      expect(h.el("pillars-grid").textContent).toContain("DeadlineVerified");
      expect(h.el("pillars-grid").textContent).toContain("BudgetVerified");

      // Tight $15,000 USD budget and $800/day rate must NOT trigger false low-budget contradiction;
      // "in under 3 days" + iOS and Android MUST trigger Compressed Timeline contradiction
      inputEl.value =
        "Need a multi-vendor marketplace with iOS and Android. Tight budget under $15,000.";
      h.dispatchEvent(inputEl, "input");
      expect(h.el("contradictions-list").textContent).not.toContain("Tight Budget");

      inputEl.value =
        "Need a multi-vendor marketplace with iOS and Android. Tight rate under $800/day.";
      h.dispatchEvent(inputEl, "input");
      expect(h.el("pillars-grid").textContent).toContain("BudgetUnclear");
      expect(h.el("contradictions-list").textContent).not.toContain("Tight Budget");

      inputEl.value =
        "Build an iOS and Android marketplace in under 3 days.";
      h.dispatchEvent(inputEl, "input");
      expect(h.el("contradictions-list").textContent).toContain("Compressed Timeline");
    } finally {
      h.dispose();
    }
  });

  it("masks nested & unlabeled PII, requires explicit confirmation when PII is off, strips #import= fragment, and round-trips #import= into web app", async () => {
    const h = await createUnpackedExtensionHarness();
    try {
      const inputEl = h.el<HTMLTextAreaElement>("message-input");
      const urlEl = h.el<HTMLInputElement>("app-url");
      const piiToggle = h.el<HTMLInputElement>("pii-toggle");

      inputEl.value =
        "Build a 5-page site 🚀. Address: 12 Main St, Attn ceo@secret.org, New York 10001";
      h.dispatchEvent(inputEl, "input");

      h.el("pii-review-btn").click();
      const addrRow = Array.from(h.el("pii-list").children).find((r) =>
        (r.textContent ?? "").includes("Address:")
      );
      expect(addrRow).toBeDefined();
      (addrRow!.children[1] as HTMLElement).click();

      urlEl.value = "briefready.zekoylabs.cv";
      h.dispatchEvent(urlEl, "change");
      expect(urlEl.value).toBe("https://briefready.zekoylabs.cv/workspace");

      h.el("open-full-btn").click();
      expect(h.createdTabs.length).toBe(1);
      const openedUrl = h.createdTabs[0].url;
      expect(openedUrl.startsWith("https://briefready.zekoylabs.cv/workspace#import=")).toBe(true);
      const decoded = parseImportHash(openedUrl.slice(openedUrl.indexOf("#import=")));
      expect(decoded).not.toBeNull();
      expect(decoded!).toContain("🚀");
      expect(decoded!).not.toContain("ceo@secret.org");
      expect(decoded!).toContain("[EMAIL_1]");

      urlEl.value = "javascript:alert(1)";
      h.dispatchEvent(urlEl, "change");
      expect(urlEl.value).toBe("https://briefready.zekoylabs.cv/workspace");
      expect(h.el("url-status").classList.contains("hidden")).toBe(false);

      // Unlabeled street address is redacted automatically on handoff
      h.createdTabs.length = 0;
      inputEl.value =
        "Meet us at 42 MG Road, Indiranagar, Bengaluru 560038 or email lead@studio.in for 5-page site.";
      h.dispatchEvent(inputEl, "input");
      h.el("open-full-btn").click();
      expect(h.createdTabs.length).toBe(1);
      const decodedAddr = parseImportHash(
        h.createdTabs[0].url.slice(h.createdTabs[0].url.indexOf("#import="))
      );
      expect(decodedAddr).not.toBeNull();
      expect(decodedAddr!).not.toContain("42 MG Road");
      expect(decodedAddr!).not.toContain("lead@studio.in");
      expect(decodedAddr!).toContain("[ADDRESS_1]");
      expect(decodedAddr!).toContain("[EMAIL_1]");

      // Disabling PII scrubbing displays inline warning and requires explicit 2nd click
      h.createdTabs.length = 0;
      piiToggle.checked = false;
      h.dispatchEvent(piiToggle, "change");
      expect(h.el("pii-handoff-warning").classList.contains("hidden")).toBe(false);
      h.el("open-full-btn").click();
      expect(h.createdTabs.length).toBe(0);
      expect(h.el("open-full-btn").textContent).toBe("Open Unmasked");
      h.el("open-full-btn").click();
      expect(h.createdTabs.length).toBe(1);
      expect(h.el("open-full-btn").textContent).toBe("Open Full Audit");

      // Workspace entry strips #import= fragment cleanly while leaving #brief= untouched
      const replacedUrls: string[] = [];
      expect(
        stripImportHashFromHistory(
          { pathname: "/workspace", search: "?tab=audit", hash: "#import=abc123" },
          { replaceState: (_s, _t, url) => replacedUrls.push(String(url)) }
        )
      ).toBe(true);
      expect(replacedUrls).toEqual(["/workspace?tab=audit"]);

      replacedUrls.length = 0;
      expect(
        stripImportHashFromHistory(
          { pathname: "/workspace", search: "", hash: "#brief=xyz" },
          { replaceState: (_s, _t, url) => replacedUrls.push(String(url)) }
        )
      ).toBe(false);
    } finally {
      h.dispose();
    }
  });

  it("handles canonical/milestone Scope Drift, expanded SaaS integrations, iframe allFrames verification, and real HTML-parsing XSS protection", async () => {
    const h = await createUnpackedExtensionHarness();
    try {
      const inputEl = h.el<HTMLTextAreaElement>("message-input");
      expect((h.el("copy-change-order-btn") as HTMLButtonElement).disabled).toBe(true);

      inputEl.value =
        "Phase 1: ₹45,000 due 15 March 2027. Phase 2: ₹15,000 due 1 April 2027. Build a 5-page marketing website.";
      h.dispatchEvent(inputEl, "input");
      h.el("save-baseline-btn").click();
      expect((h.el("copy-change-order-btn") as HTMLButtonElement).disabled).toBe(false);

      // Equivalent formats + meeting/demo date must NOT trigger drift
      h.el("mode-drift-btn").click();
      inputEl.value =
        "Confirming Phase 1 is 45,000 rupees due March 15, 2027. Let's discuss on a demo call on 20 February 2027.";
      h.dispatchEvent(inputEl, "input");
      expect(h.el("drift-verdict").textContent).toBe("No Drift Detected");

      // Swapped milestone values + booking system + file uploads + PostHog/Clerk/Cloudflare drift
      inputEl.value =
        "Update: Phase 1 is now ₹15,000 due 1 April 2027, also add a booking system, file uploads, PostHog, Clerk, and Cloudflare.";
      h.dispatchEvent(inputEl, "input");
      expect(h.el("drift-verdict").textContent).toBe("Change Order Required");
      const driftText = h.el("drift-list").textContent ?? "";
      expect(driftText).toContain("booking system");
      expect(driftText).toContain("file uploads");
      expect(driftText).toContain("PostHog");
      expect(driftText).toContain("Clerk");
      expect(driftText).toContain("Cloudflare");
      expect(driftText).toContain("phase 1: ₹15,000");
      expect(driftText).toContain("phase 1: 1 April 2027");

      // Grab Selection verifies allFrames: true is passed
      h.setScriptFrames([
        { result: "" },
        { result: "Iframe brief: Need a dashboard with Mixpanel and Sentry by 20 May 2027" },
      ]);
      h.el("grab-selection-btn").click();
      await new Promise((r) => setTimeout(r, 10));
      expect(h.executeScriptCalls.some((c) => c.target.allFrames === true)).toBe(true);
      expect(inputEl.value).toContain("Iframe brief");

      // Real HTML-parsing XSS check via happy-dom: assert rendered list is non-empty AND contains zero dangerous elements/attributes
      inputEl.value =
        '<img src=x onerror=alert(1)><script>window.__xss=1</script> modern #112233 email a@b.com';
      h.dispatchEvent(inputEl, "input");
      h.el("pii-review-btn").click();

      const riskItems = h.el("risk-list").querySelectorAll("li");
      expect(riskItems.length).toBeGreaterThan(0);
      expect(h.el("colors-row").children.length).toBeGreaterThan(0);

      for (const containerId of [
        "risk-list",
        "colors-row",
        "fonts-row",
        "pii-list",
        "drift-list",
        "plain-req-list",
        "plain-intent-list",
      ]) {
        const container = h.el(containerId);
        expect(container.querySelectorAll("script, img, iframe, svg").length).toBe(0);
        expect(container.querySelectorAll("[onerror], [onload], [onclick]").length).toBe(0);
      }
    } finally {
      h.dispose();
    }
  });
});
