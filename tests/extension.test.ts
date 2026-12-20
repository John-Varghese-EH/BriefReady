import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { parseImportHash } from "@/domain/share-link";

const REPO_ROOT = process.cwd();
const ZIP_PATH = path.join(
  REPO_ROOT,
  "public",
  "downloads",
  "briefready-extension.zip"
);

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

  set innerHTML(val: string) {
    this._text = String(val ?? "");
    this.children = [];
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

async function createUnpackedExtensionHarness(initialStorage: Record<string, unknown> = {}) {
  const zipBytes = fs.readFileSync(ZIP_PATH);
  const zip = await JSZip.loadAsync(zipBytes);
  const html = await zip.file("sidepanel.html")!.async("string");
  const sidepanelJs = await zip.file("sidepanel.js")!.async("string");
  const backgroundJs = await zip.file("background.js")!.async("string");

  // Parse every element with an id from sidepanel.html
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

  const storageState: Record<string, unknown> = { ...initialStorage };
  const storageChangeListeners: Array<
    (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void
  > = [];
  const createdTabs: Array<{ url: string }> = [];
  const callOrder: string[] = [];
  const createdMenus: Array<{ id: string; title: string }> = [];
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
    tabs: {
      query() {
        return Promise.resolve([{ id: 42, windowId: 7 }]);
      },
      create(opts: { url: string }) {
        createdTabs.push(opts);
        return Promise.resolve(opts);
      },
    },
    scripting: {
      executeScript() {
        if (scriptThrows) {
          return Promise.reject(new Error("Cannot access a chrome:// URL"));
        }
        return Promise.resolve(scriptFramesResult);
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
          for (const k of keys) delete storageState[k];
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

  return {
    el: (id: string) => elementsById.get(id)!,
    documentElement,
    createdTabs,
    createdMenus,
    callOrder,
    triggerInstall: () => onInstalledCb?.(),
    triggerContextMenu: (menuItemId: string, selectionText: string) =>
      onContextMenuClickCb?.({ menuItemId, selectionText }, { windowId: 7 }),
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
  it("packages briefready-extension.zip with POSIX paths, valid MV3 manifest, PNG icons, and strict CSP-clean HTML", async () => {
    expect(fs.existsSync(ZIP_PATH)).toBe(true);
    const zip = await JSZip.loadAsync(fs.readFileSync(ZIP_PATH));
    const entryNames = Object.keys(zip.files);

    // Every ZIP entry must use POSIX forward slashes (no Windows backslashes)
    for (const name of entryNames) {
      expect(name, `ZIP entry "${name}" contains Windows backslash`).not.toContain("\\");
    }

    const manifestRaw = await zip.file("manifest.json")?.async("string");
    expect(manifestRaw).toBeDefined();
    const manifest = JSON.parse(manifestRaw!) as {
      manifest_version: number;
      permissions: string[];
      icons: Record<string, string>;
      action: { default_icon: Record<string, string> };
      background: { service_worker: string };
      side_panel: { default_path: string };
    };

    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toEqual(
      expect.arrayContaining(["activeTab", "scripting", "sidePanel", "contextMenus", "storage"])
    );
    expect(zip.file(manifest.background.service_worker)).not.toBeNull();
    expect(zip.file(manifest.side_panel.default_path)).not.toBeNull();

    // Every icon referenced in manifest.json exists and has valid PNG magic bytes
    for (const iconPath of Object.values(manifest.icons)) {
      const iconFile = zip.file(iconPath);
      expect(iconFile, `Missing icon ${iconPath}`).not.toBeNull();
      const bytes = await iconFile!.async("uint8array");
      expect(bytes[0]).toBe(0x89);
      expect(bytes[1]).toBe(0x50);
      expect(bytes[2]).toBe(0x4e);
      expect(bytes[3]).toBe(0x47);
    }

    // Strict MV3 CSP: no inline <script>, no inline style=, no on*= attributes in sidepanel.html
    const html = await zip.file("sidepanel.html")!.async("string");
    expect(html).not.toMatch(/<script[^>]*>[\s\S]+?<\/script>/i);
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
    expect(html).not.toMatch(/\sstyle\s*=/i);
  });

  it("registers context menus on install and opens sidePanel synchronously before async storage writes", async () => {
    const h = await createUnpackedExtensionHarness();
    h.triggerInstall();
    expect(h.createdMenus.map((m) => m.id)).toEqual([
      "briefready-audit-selection",
      "briefready-drift-selection",
    ]);
    expect(h.callOrder).toContain("setPanelBehavior");

    h.callOrder.length = 0;
    h.triggerContextMenu("briefready-audit-selection", "Need a website by Friday");
    expect(h.callOrder[0]).toBe("sidePanel.open:7");
    expect(h.callOrder[1]).toBe("storage.set");
    expect(h.el("message-input").value).toBe("Need a website by Friday");
    expect(h.el("audit-panel").classList.contains("hidden")).toBe(false);
  });

  it("audits Sample Brief accurately (flags contradictions & Do Not Quote Yet) and rejects false positives", async () => {
    const h = await createUnpackedExtensionHarness();
    h.el("sample-btn").click();

    expect(h.el("verdict-text").textContent).toBe("Do Not Quote Yet");
    expect(h.el("contradictions-box").classList.contains("hidden")).toBe(false);
    expect(h.el("contradictions-list").textContent).toContain("Compressed Timeline");
    expect(h.el("pii-bar").classList.contains("hidden")).toBe(false);
    expect(h.el("pii-summary").textContent).toContain("4 masked locally");
    expect(h.el("colors-row").textContent).toContain("#D95D39");
    expect(h.el("fonts-row").textContent).toContain("Plus Jakarta Sans");

    // False-positive traps: "50 users", "fetch", "sketch", "Ticket #404", "font-semibold", "Courier delivery", "rgb(foo bar)", "₹15000-25000"
    const trapInput =
      "We need a 5-page website for 50 users to fetch sketch data, Ticket #404, font-semibold, Courier delivery, rgb(foo bar), ₹15000-25000.";
    h.el("message-input").value = trapInput;
    h.el("message-input").dispatch("input");

    expect(h.el("risk-list").textContent).not.toContain('"etc"');
    expect(h.el("pii-bar").classList.contains("hidden")).toBe(true);
    expect(h.el("tokens-card").classList.contains("hidden")).toBe(true);
    // Budget range ₹15000-25000 must be Unclear, not Verified
    expect(h.el("pillars-grid").textContent).toContain("BudgetUnclear");
  });

  it("masks nested PII cleanly, normalizes workspace URLs, blocks javascript: URLs, and round-trips #import= into web app parseImportHash", async () => {
    const h = await createUnpackedExtensionHarness();
    h.el("message-input").value =
      "Build a 5-page site 🚀. Address: 12 Main St, Attn ceo@secret.org, New York 10001";
    h.el("message-input").dispatch("input");

    // Open PII review and allowlist the outer Address
    h.el("pii-review-btn").click();
    const rows = h.el("pii-list").children;
    const addrRow = rows.find((r) => r.textContent.includes("Address:"));
    expect(addrRow).toBeDefined();
    // Click the Allow button on the Address row
    addrRow!.children[1].click();

    // Enter a scheme-less root domain without /workspace
    h.el("app-url").value = "briefready.zekoylabs.cv";
    h.el("app-url").dispatch("change");
    expect(h.el("app-url").value).toBe("https://briefready.zekoylabs.cv/workspace");

    // Open Full Audit -> verify URL, inner email STILL masked, and web app parseImportHash decodes cleanly
    h.el("open-full-btn").click();
    expect(h.createdTabs.length).toBe(1);
    const openedUrl = h.createdTabs[0].url;
    expect(openedUrl.startsWith("https://briefready.zekoylabs.cv/workspace#import=")).toBe(true);
    const hash = openedUrl.slice(openedUrl.indexOf("#import="));
    const decoded = parseImportHash(hash);
    expect(decoded).not.toBeNull();
    expect(decoded!).toContain("🚀");
    expect(decoded!).not.toContain("ceo@secret.org");
    expect(decoded!).toContain("[EMAIL_1]");

    // Unsafe javascript: URL must be rejected with warning and fallback to HTTPS default
    h.el("app-url").value = "javascript:alert(1)";
    h.el("app-url").dispatch("change");
    expect(h.el("app-url").value).toBe("https://briefready.zekoylabs.cv/workspace");
    expect(h.el("url-status").classList.contains("hidden")).toBe(false);
  });

  it("handles Scope Drift baseline pinning, budget/date/integration drift detection, Change Order copy, Grab Selection iframes, and XSS payloads safely", async () => {
    const h = await createUnpackedExtensionHarness();

    // Before pinning baseline, Copy Change Order must be disabled
    expect(h.el("copy-change-order-btn").disabled).toBe(true);

    // Pin baseline
    h.el("message-input").value =
      "Build a 5-page author website, budget 45,000 rupees, launch on 15 March 2027.";
    h.el("message-input").dispatch("input");
    h.el("save-baseline-btn").click();
    expect(h.el("clear-baseline-btn").classList.contains("hidden")).toBe(false);
    expect(h.el("copy-change-order-btn").disabled).toBe(false);

    // Enter follow-up with budget cut, date shift, ERP integration, and minimizer
    h.el("mode-drift-btn").click();
    h.el("message-input").value =
      "Just add ERP sync, cut budget to 5,000 rupees, and move launch to 1 February 2027.";
    h.el("message-input").dispatch("input");

    expect(h.el("drift-verdict").textContent).toBe("Change Order Required");
    const driftText = h.el("drift-list").textContent;
    expect(driftText).toContain("ERP");
    expect(driftText).toContain("5,000 rupees");
    expect(driftText).toContain("1 February 2027");
    expect(driftText).toContain("Just add");

    // Copy Change Order
    h.el("copy-change-order-btn").click();
    await Promise.resolve();
    expect(h.getClipboard()).toContain("Change Order");
    expect(h.getClipboard()).toContain("ERP");

    // Clear baseline disables Copy Change Order again
    h.el("clear-baseline-btn").click();
    expect(h.el("copy-change-order-btn").disabled).toBe(true);

    // Grab Selection picks up text from an iframe
    h.setScriptFrames([
      { result: "" },
      { result: "Iframe brief: Need a dashboard with Stripe by 20 May 2027" },
    ]);
    h.el("grab-selection-btn").click();
    await new Promise((r) => setTimeout(r, 10));
    expect(h.el("message-input").value).toContain("Iframe brief");

    // Grab Selection on restricted chrome:// tab with empty clipboard shows status feedback
    h.setScriptThrows(true);
    h.setClipboard("");
    h.setClipboardBlocked(true);
    h.el("grab-selection-btn").click();
    await new Promise((r) => setTimeout(r, 10));
    expect(h.el("status-banner").classList.contains("hidden")).toBe(false);
    expect(h.el("status-banner").textContent).toContain("No text highlighted");

    // XSS payload stays inert text (never creates <script> or <img> nodes)
    h.el("message-input").value =
      '<img src=x onerror=alert(1)><script>window.__xss=1</script> modern #112233';
    h.el("message-input").dispatch("input");
    const allRiskTags = h.el("risk-list").children.map((c) => c.tagName);
    expect(allRiskTags.every((t) => t === "LI")).toBe(true);
  });
});
