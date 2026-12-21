const MENU_ID = "briefready-audit-selection";
const DRIFT_MENU_ID = "briefready-drift-selection";
const PENDING_KEY = "briefready_ext_pending_selection";
const CHROMIUM_PANEL_API = "sidePanel";
let selectionSeq = 0;

function getChromiumSidePanel() {
  if (typeof chrome === "undefined" || !chrome) return null;
  const api = chrome[CHROMIUM_PANEL_API];
  return api && typeof api === "object" ? api : null;
}

function getFirefoxSidebarAction() {
  if (typeof browser !== "undefined" && browser && browser.sidebarAction) {
    return browser.sidebarAction;
  }
  if (typeof chrome !== "undefined" && chrome && chrome.sidebarAction) {
    return chrome.sidebarAction;
  }
  return null;
}

function safeSlice(input, maxLen) {
  if (input.length <= maxLen) return input;
  let end = maxLen;
  const code = input.charCodeAt(end - 1);
  if (code >= 0xd800 && code <= 0xdbff) {
    end -= 1;
  }
  return input.slice(0, end);
}

function registerMenus() {
  if (!chrome.contextMenus) return;
  chrome.contextMenus.removeAll(() => {
    void chrome.runtime.lastError;
    chrome.contextMenus.create(
      {
        id: MENU_ID,
        title: "Audit with BriefReady",
        contexts: ["selection"],
      },
      () => void chrome.runtime.lastError
    );
    chrome.contextMenus.create(
      {
        id: DRIFT_MENU_ID,
        title: "Check Scope Drift with BriefReady",
        contexts: ["selection"],
      },
      () => void chrome.runtime.lastError
    );
  });
}

function openPanelSynchronously(targetWindowId) {
  const sidePanelApi = getChromiumSidePanel();
  if (
    targetWindowId !== null &&
    sidePanelApi &&
    typeof sidePanelApi.open === "function"
  ) {
    Promise.resolve(sidePanelApi.open({ windowId: targetWindowId })).catch(() => {});
    return;
  }
  const sidebarAction = getFirefoxSidebarAction();
  if (sidebarAction && typeof sidebarAction.open === "function") {
    Promise.resolve(sidebarAction.open()).catch(() => {});
  }
}

chrome.runtime.onInstalled.addListener(() => {
  registerMenus();

  const sidePanelApi = getChromiumSidePanel();
  if (sidePanelApi && typeof sidePanelApi.setPanelBehavior === "function") {
    Promise.resolve(
      sidePanelApi.setPanelBehavior({ openPanelOnActionClick: true })
    ).catch(() => {});
  }
});

if (chrome.action && chrome.action.onClicked) {
  chrome.action.onClicked.addListener((tab) => {
    const targetWindowId = tab && typeof tab.windowId === "number" ? tab.windowId : null;
    openPanelSynchronously(targetWindowId);
  });
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!info.selectionText) return;
  if (info.menuItemId !== MENU_ID && info.menuItemId !== DRIFT_MENU_ID) return;

  const targetWindowId = tab && typeof tab.windowId === "number" ? tab.windowId : null;

  // Open side panel or Firefox sidebar synchronously inside the user-gesture handler
  openPanelSynchronously(targetWindowId);

  selectionSeq += 1;
  chrome.storage.local
    .set({
      [PENDING_KEY]: {
        text: safeSlice(String(info.selectionText), 8000),
        mode: info.menuItemId === DRIFT_MENU_ID ? "drift" : "audit",
        windowId: targetWindowId,
        nonce: `${Date.now()}-${selectionSeq}`,
      },
    })
    .catch(() => {});
});
