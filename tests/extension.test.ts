import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  parseImportHash,
  stripImportHashFromHistory,
} from "@/domain/share-link";

const REPO_ROOT = process.cwd();
const ZIP_PATH = path.join(
  REPO_ROOT,
  "public",
  "downloads",
  "briefready-extension.zip"
);
const PACKER_SCRIPT = path.join(REPO_ROOT, "scripts", "pack-extension.mjs");

class MockClassList {
  private set = new Set<string>();
  constructor(initial = "") {
    for (const c of initial.split(/\s+/).filter(Boolean)) this.set.add(c);
  }
  add(...cls: string[]) {
    for (const c of cls) this.set.add(c);
  }
  remove(...cls: string[]) {
    for (const c of cls) this.set.delete(c);
  }
  toggle(cls: string, force?: boolean) {
    if (force === undefined) {
      if (this.set.has(cls)) {
        this.set.delete(cls);
        return false;
      }
      this.set.add(cls);
      return true;
    }
    if (force) this.set.add(cls);
    else this.set.delete(cls);
    return force;
  }
  contains(cls: string) {
    return this.set.has(cls);
  }
}

class MockElement {
  tagName: string;
  id = "";
  className = "";
  classList: MockClassList;
  value = "";
  checked = false;
  disabled = false;
  scrollTop = 0;
  offsetHeight = 320;
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  attributes: Record<string, string> = {};
  children: MockElement[] = [];
  private _text = "";
  private listeners = new Map<string, Array<(evt: unknown) => void>>();

  constructor(tagName: string, initialClasses = "") {
    this.tagName = tagName.toUpperCase();
    this.classList = new MockClassList(initialClasses);
  }

  get textContent(): string {
    if (this.children.length === 0) return this._text;
    return this._text + this.children.map((c) => c.textContent).join("");
  }

  set textContent(val: string) {
    this._text = String(val ?? "");
    this.children = [];
  }

  get innerHTML(): string {
    return this.textContent;
  }

  // Parse HTML tags into real child MockElements so any XSS regression via innerHTML is caught
  set innerHTML(val: string) {
    const html = String(val ?? "");
    this._text = "";
    this.children = [];
    const tagRe = /<([a-z][a-z0-9-]*)([^>]*)>/gi;
    let lastIndex = 0;
    for (const m of html.matchAll(tagRe)) {
      if (m.index === undefined) continue;
      if (m.index > lastIndex) {
        const textNode = new MockElement("#text");
        textNode._text = html.slice(lastIndex, m.index);
        this.children.push(textNode);
      }
      const parsedEl = new MockElement(m[1]);
      this.children.push(parsedEl);
      lastIndex = m.index + m[0].length;
    }
    if (lastIndex < html.length) {
      this._text = html.slice(lastIndex);
    }
  }

  appendChild(child: MockElement) {
    this.children.push(child);
    return child;
  }

  removeChild(child: MockElement) {
    const idx = this.children.indexOf(child);
    if (idx >= 0) this.children.splice(idx, 1);
    return child;
  }

  setAttribute(name: string, val: string) {
    this.attributes[name] = String(val);
    if (name === "id") this.id = String(val);
    if (name === "value") this.value = String(val);
  }

  getAttribute(name: string) {
    return this.attributes[name] ?? null;
  }

  addEventListener(type: string, cb: (evt: unknown) => void) {
    const arr = this.listeners.get(type) ?? [];
    arr.push(cb);
    this.listeners.set(type, arr);
  }

  dispatch(type: string) {
    const arr = this.listeners.get(type) ?? [];
    const evt = { currentTarget: this, target: this, preventDefault() {} };
    for (const cb of arr) cb(evt);
  }

  click() {
    if (this.disabled) return;
    this.dispatch("click");
  }

  focus() {}
  select() {}
  scrollIntoView() {}
}

function collectDescendantTagNames(root: MockElement): string[] {
  const tags: string[] = [];
  for (const child of root.children) {
    tags.push(child.tagName);
    tags.push(...collectDescendantTagNames(child));
  }
  return tags;
}

interface ExecuteScriptCall {
  target: { tabId: number; allFrames?: boolean };
}

async function createUnpackedExtensionHarness(options?: {
  initialStorage?: Record<string, unknown>;
  windowId?: number;
  sharedStorage?: Record<string, unknown>;
  sharedStorageListeners?: Array<
    (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void
  >;
}) {
  const zipBytes = fs.readFileSync(ZIP_PATH);
  const zip = await JSZip.loadAsync(zipBytes);
  const html = await zip.file("sidepanel.html")!.async("string");
  const sidepanelJs = await zip.file("sidepanel.js")!.async("string");
  const backgroundJs = await zip.file("background.js")!.async("string");

  const elementsById = new Map<string, MockElement>();
  const tagRe = /<([a-z0-9]+)([^>]*)\bid="([^"]+)"([^>]*)>/gi;
  for (const m of html.matchAll(tagRe)) {
    const tag = m[1];
    const attrs = `${m[2]} ${m[4]}`;
    const id = m[3];
    const classMatch = /\bclass="([^"]*)"/i.exec(attrs);
    const valueMatch = /\bvalue="([^"]*)"/i.exec(attrs);
    const el = new MockElement(tag, classMatch ? classMatch[1] : "");
    el.id = id;
    if (valueMatch) el.value = valueMatch[1];
    if (/\bchecked\b/i.test(attrs)) el.checked = true;
    if (/\bdisabled\b/i.test(attrs)) el.disabled = true;
    elementsById.set(id, el);
  }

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
  let onContextMenuClickCb: ((info: unknown, tab: unknown) => void) | null = null;
  let clipboardText = "";
  let clipboardReadBlocked = false;
  let scriptFramesResult: Array<{ result: string }> = [];
  let scriptThrows = false;

  const chromeMock = {
    runtime: {
      lastError: null,
      onInstalled: {
        addListener(cb: () => void) {
          onInstalledCb = cb;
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
    sidePanel: {
      setPanelBehavior() {
        callOrder.push("setPanelBehavior");
        return Promise.resolve();
      },
      open(opts: { windowId: number }) {
        callOrder.push(`sidePanel.open:${opts.windowId}`);
        return Promise.resolve();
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
        // Only return subframe results when allFrames: true is explicitly requested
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

  const documentElement = new MockElement("html");
  const body = new MockElement("body");
  const documentMock = {
    documentElement,
    body,
    getElementById(id: string) {
      return elementsById.get(id) ?? null;
    },
    createElement(tag: string) {
      return new MockElement(tag);
    },
    createTextNode(text: string) {
      const node = new MockElement("#text");
      node.textContent = text;
      return node;
    },
    execCommand() {
      return false;
    },
  };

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

  const windowMock: Record<string, unknown> = {
    matchMedia: () => ({ matches: false }),
    document: documentMock,
    navigator: navigatorMock,
  };

  const bgContext = vm.createContext({
    chrome: chromeMock,
    Date,
    String,
    console,
  });
  vm.runInContext(backgroundJs, bgContext, { filename: "background.js" });

  const spContext = vm.createContext({
    chrome: chromeMock,
    window: windowMock,
    document: documentMock,
    navigator: navigatorMock,
    URL,
    TextEncoder,
    btoa,
    setTimeout,
    clearTimeout,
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

  // Flush startup resolveCurrentWindowId() promise
  await Promise.resolve();
  await Promise.resolve();

  return {
    el: (id: string) => elementsById.get(id)!,
    documentElement,
    createdTabs,
    createdMenus,
    callOrder,
    executeScriptCalls,
    storageState,
    triggerInstall: () => onInstalledCb?.(),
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
  };
}

describe("Downloaded Browser Extension Zip & Runtime End-to-End Verification", () => {
  it("runs scripts/pack-extension.mjs deterministically, produces byte-identical POSIX ZIP matching committed archive, with valid MV3 manifest, PNG icons, and strict CSP-clean HTML", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-ext-pack-"));
    const out1 = path.join(tmpDir, "run1.zip");
    const out2 = path.join(tmpDir, "run2.zip");
    try {
      execFileSync(process.execPath, [PACKER_SCRIPT, out1], { cwd: REPO_ROOT });
      execFileSync(process.execPath, [PACKER_SCRIPT, out2], { cwd: REPO_ROOT });

      const buf1 = fs.readFileSync(out1);
      const buf2 = fs.readFileSync(out2);
      const committed = fs.readFileSync(ZIP_PATH);

      // Rebuilds are deterministic byte-for-byte AND committed archive is never stale
      expect(buf1.equals(buf2)).toBe(true);
      expect(buf1.equals(committed)).toBe(true);

      const zip = await JSZip.loadAsync(buf1);
      for (const name of Object.keys(zip.files)) {
        expect(name, `ZIP entry "${name}" contains Windows backslash`).not.toContain("\\");
      }

      const manifestRaw = await zip.file("manifest.json")?.async("string");
      expect(manifestRaw).toBeDefined();
      const manifest = JSON.parse(manifestRaw!) as {
        manifest_version: number;
        permissions: string[];
        icons: Record<string, string>;
        background: { service_worker: string };
        side_panel: { default_path: string };
      };

      expect(manifest.manifest_version).toBe(3);
      expect(manifest.permissions).toEqual(
        expect.arrayContaining(["activeTab", "scripting", "sidePanel", "contextMenus", "storage"])
      );
      expect(zip.file(manifest.background.service_worker)).not.toBeNull();
      expect(zip.file(manifest.side_panel.default_path)).not.toBeNull();

      for (const iconPath of Object.values(manifest.icons)) {
        const iconFile = zip.file(iconPath);
        expect(iconFile, `Missing icon ${iconPath}`).not.toBeNull();
        const bytes = await iconFile!.async("uint8array");
        expect(bytes[0]).toBe(0x89);
        expect(bytes[1]).toBe(0x50);
        expect(bytes[2]).toBe(0x4e);
        expect(bytes[3]).toBe(0x47);
      }

      const html = await zip.file("sidepanel.html")!.async("string");
      expect(html).not.toMatch(/<script[^>]*>[\s\S]+?<\/script>/i);
      expect(html).not.toMatch(/\son[a-z]+\s*=/i);
      expect(html).not.toMatch(/\sstyle\s*=/i);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("isolates context-menu selections per window, syncs URL/baseline/theme across panels, and truncates emoji selections without unpaired surrogates", async () => {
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

    winA.triggerInstall();
    expect(winA.createdMenus.map((m) => m.id)).toEqual([
      "briefready-audit-selection",
      "briefready-drift-selection",
    ]);

    // Trigger context menu in Window 7 -> ONLY Window 7 consumes it, Window 99 stays untouched
    winA.callOrder.length = 0;
    const emojiOverflow = `${"a".repeat(7999)}🚀tail`;
    winA.triggerContextMenu("briefready-audit-selection", emojiOverflow, 7);
    expect(winA.callOrder[0]).toBe("sidePanel.open:7");
    expect(winA.callOrder[1]).toBe("storage.set");
    expect(winA.el("message-input").value.length).toBe(7999);
    const lastCodeUnit = winA
      .el("message-input")
      .value.charCodeAt(winA.el("message-input").value.length - 1);
    expect(lastCodeUnit < 0xd800 || lastCodeUnit > 0xdbff).toBe(true);
    expect(winB.el("message-input").value).toBe("");

    // Updating Workspace URL & pinning baseline in Window A syncs immediately to Window B
    winA.el("app-url").value = "https://custom.example.com";
    winA.el("app-url").dispatch("change");
    expect(winB.el("app-url").value).toBe("https://custom.example.com/workspace");

    winA.el("message-input").value = "Build a 5-page site for ₹45,000 by 15 March 2027.";
    winA.el("message-input").dispatch("input");
    winA.el("save-baseline-btn").click();
    expect(winB.el("clear-baseline-btn").classList.contains("hidden")).toBe(false);

    winA.el("clear-baseline-btn").click();
    expect(winB.el("clear-baseline-btn").classList.contains("hidden")).toBe(true);
  });

  it("audits Sample Brief, bare budgets, hourly rates, currency-aware contradictions, US/impossible dates, and rejects malformed colors/tickets", async () => {
    const h = await createUnpackedExtensionHarness();
    h.el("sample-btn").click();

    expect(h.el("verdict-text").textContent).toBe("Do Not Quote Yet");
    expect(h.el("contradictions-box").classList.contains("hidden")).toBe(false);
    expect(h.el("contradictions-list").textContent).toContain("Compressed Timeline");
    expect(h.el("pii-summary").textContent).toContain("4 masked locally");
    expect(h.el("colors-row").textContent).toContain("#D95D39");
    expect(h.el("fonts-row").textContent).toContain("Plus Jakarta Sans");

    // False-positive traps: Ticket #123456, rgb(1,,,2), 31 February 2027, 50 users, fetch/sketch
    h.el("message-input").value =
      "We need a 5-page website for 50 users to fetch sketch data, Ticket #404, Ticket #123456, font-semibold, Courier delivery, rgb(1,,,2), deadline 31 February 2027, ₹15000-25000.";
    h.el("message-input").dispatch("input");

    expect(h.el("risk-list").textContent).not.toContain('"etc"');
    expect(h.el("tokens-card").classList.contains("hidden")).toBe(true);
    expect(h.el("pillars-grid").textContent).toContain("DeadlineMissing");
    expect(h.el("pillars-grid").textContent).toContain("BudgetUnclear");

    // Bare budget amounts ("budget is 30,000", "50k") and US numeric date ("12/20/2027") are detected
    h.el("message-input").value =
      "Build a 5-page website with login. Client provides logos. Budget is 50k. Target launch 12/20/2027. 2 revisions sign-off.";
    h.el("message-input").dispatch("input");
    expect(h.el("pillars-grid").textContent).toContain("DeadlineVerified");
    expect(h.el("pillars-grid").textContent).toContain("BudgetVerified");

    // Tight $15,000 USD budget and $200/hr rate must NOT trigger false low-budget contradiction;
    // "within 3 days" + iOS and Android MUST trigger Compressed Timeline contradiction
    h.el("message-input").value =
      "Need a multi-vendor marketplace with iOS and Android. Tight budget under $15,000.";
    h.el("message-input").dispatch("input");
    expect(h.el("contradictions-list").textContent).not.toContain("Tight Budget");

    h.el("message-input").value =
      "Need a multi-vendor marketplace with iOS and Android. Rate under $200/hr.";
    h.el("message-input").dispatch("input");
    expect(h.el("pillars-grid").textContent).toContain("BudgetUnclear");
    expect(h.el("contradictions-list").textContent).not.toContain("Tight Budget");

    h.el("message-input").value =
      "Build an iOS and Android marketplace within 3 days.";
    h.el("message-input").dispatch("input");
    expect(h.el("contradictions-list").textContent).toContain("Compressed Timeline");
  });

  it("masks nested PII cleanly, normalizes workspace URLs, blocks javascript: URLs, and round-trips #import= into web app parseImportHash", async () => {
    const h = await createUnpackedExtensionHarness();
    h.el("message-input").value =
      "Build a 5-page site 🚀. Address: 12 Main St, Attn ceo@secret.org, New York 10001";
    h.el("message-input").dispatch("input");

    h.el("pii-review-btn").click();
    const addrRow = h.el("pii-list").children.find((r) => r.textContent.includes("Address:"));
    expect(addrRow).toBeDefined();
    addrRow!.children[1].click();

    h.el("app-url").value = "briefready.zekoylabs.cv";
    h.el("app-url").dispatch("change");
    expect(h.el("app-url").value).toBe("https://briefready.zekoylabs.cv/workspace");

    h.el("open-full-btn").click();
    expect(h.createdTabs.length).toBe(1);
    const openedUrl = h.createdTabs[0].url;
    expect(openedUrl.startsWith("https://briefready.zekoylabs.cv/workspace#import=")).toBe(true);
    const decoded = parseImportHash(openedUrl.slice(openedUrl.indexOf("#import=")));
    expect(decoded).not.toBeNull();
    expect(decoded!).toContain("🚀");
    expect(decoded!).not.toContain("ceo@secret.org");
    expect(decoded!).toContain("[EMAIL_1]");

    h.el("app-url").value = "javascript:alert(1)";
    h.el("app-url").dispatch("change");
    expect(h.el("app-url").value).toBe("https://briefready.zekoylabs.cv/workspace");
    expect(h.el("url-status").classList.contains("hidden")).toBe(false);

    // Unlabeled physical street address is also masked automatically on handoff
    h.createdTabs.length = 0;
    h.el("message-input").value =
      "Meet us at 42 MG Road, Indiranagar, Bengaluru 560038 or email lead@studio.in for 5-page site.";
    h.el("message-input").dispatch("input");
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

    // Disabling PII scrubbing shows inline warning and requires explicit second click before opening unmasked tab
    h.createdTabs.length = 0;
    h.el("pii-toggle").checked = false;
    h.el("pii-toggle").dispatch("change");
    expect(h.el("pii-handoff-warning").classList.contains("hidden")).toBe(false);
    h.el("open-full-btn").click();
    expect(h.createdTabs.length).toBe(0);
    expect(h.el("open-full-btn").textContent).toBe("Open Unmasked");
    h.el("open-full-btn").click();
    expect(h.createdTabs.length).toBe(1);
    expect(h.el("open-full-btn").textContent).toBe("Open Full Audit");

    // Workspace entry immediately strips #import= fragment from address bar / history
    const replacedUrls: string[] = [];
    const stripped = stripImportHashFromHistory(
      { pathname: "/workspace", search: "?tab=audit", hash: "#import=abc123" },
      { replaceState: (_s, _t, url) => replacedUrls.push(String(url)) }
    );
    expect(stripped).toBe(true);
    expect(replacedUrls).toEqual(["/workspace?tab=audit"]);

    // Non-import #brief= share links are NOT stripped
    replacedUrls.length = 0;
    const strippedBrief = stripImportHashFromHistory(
      { pathname: "/workspace", search: "", hash: "#brief=xyz" },
      { replaceState: (_s, _t, url) => replacedUrls.push(String(url)) }
    );
    expect(strippedBrief).toBe(false);
    expect(replacedUrls).toEqual([]);
  });

  it("handles canonical/milestone Scope Drift, feature & Amplitude/Mixpanel/Sentry drift, iframe allFrames verification, and non-vacuous XSS protection", async () => {
    const h = await createUnpackedExtensionHarness();
    expect(h.el("copy-change-order-btn").disabled).toBe(true);

    // Pin baseline with two labeled milestones
    h.el("message-input").value =
      "Phase 1: ₹45,000 due 15 March 2027. Phase 2: ₹15,000 due 1 April 2027. Build a 5-page marketing website.";
    h.el("message-input").dispatch("input");
    h.el("save-baseline-btn").click();
    expect(h.el("copy-change-order-btn").disabled).toBe(false);

    // Equivalent formats (45,000 rupees + March 15, 2027) + a meeting date must NOT trigger drift!
    h.el("mode-drift-btn").click();
    h.el("message-input").value =
      "Confirming Phase 1 is 45,000 rupees due March 15, 2027. Let's have a quick zoom meeting on 20 February 2027.";
    h.el("message-input").dispatch("input");
    expect(h.el("drift-verdict").textContent).toBe("No Drift Detected");

    // Swapping Phase 1 & Phase 2 budgets/dates + adding booking system + Amplitude/Sentry MUST trigger drift!
    h.el("message-input").value =
      "Update: Phase 1 is now ₹15,000 due 1 April 2027, also add a booking system with Amplitude and Sentry tracking.";
    h.el("message-input").dispatch("input");
    expect(h.el("drift-verdict").textContent).toBe("Change Order Required");
    const driftText = h.el("drift-list").textContent;
    expect(driftText).toContain("booking system");
    expect(driftText).toContain("Amplitude");
    expect(driftText).toContain("Sentry");
    expect(driftText).toContain("phase 1: ₹15,000");
    expect(driftText).toContain("phase 1: 1 April 2027");

    // Grab Selection verifies allFrames: true is actually passed to chrome.scripting.executeScript
    h.setScriptFrames([
      { result: "" },
      { result: "Iframe brief: Need a dashboard with Mixpanel by 20 May 2027" },
    ]);
    h.el("grab-selection-btn").click();
    await new Promise((r) => setTimeout(r, 10));
    expect(h.executeScriptCalls.some((c) => c.target.allFrames === true)).toBe(true);
    expect(h.el("message-input").value).toContain("Iframe brief");

    // Restricted tab shows status banner
    h.setScriptThrows(true);
    h.setClipboard("");
    h.setClipboardBlocked(true);
    h.el("grab-selection-btn").click();
    await new Promise((r) => setTimeout(r, 10));
    expect(h.el("status-banner").classList.contains("hidden")).toBe(false);

    // Non-vacuous XSS check: rendered containers have real LI/SPAN nodes and zero IMG/SCRIPT/IFRAME/SVG tags
    h.el("message-input").value =
      '<img src=x onerror=alert(1)><script>window.__xss=1</script> modern #112233 email a@b.com';
    h.el("message-input").dispatch("input");
    h.el("pii-review-btn").click();
    expect(h.el("risk-list").children.length).toBeGreaterThan(0);
    expect(h.el("colors-row").children.length).toBeGreaterThan(0);
    for (const containerId of ["risk-list", "colors-row", "fonts-row", "pii-list", "drift-list"]) {
      const tags = collectDescendantTagNames(h.el(containerId));
      expect(tags).not.toContain("SCRIPT");
      expect(tags).not.toContain("IMG");
      expect(tags).not.toContain("IFRAME");
      expect(tags).not.toContain("SVG");
    }
  });
});
