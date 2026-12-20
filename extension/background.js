const MENU_ID = "briefready-audit-selection";
const DRIFT_MENU_ID = "briefready-drift-selection";
const PENDING_KEY = "briefready_ext_pending_selection";
let selectionSeq = 0;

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

chrome.runtime.onInstalled.addListener(() => {
  registerMenus();

  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch(() => {});
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!info.selectionText) return;
  if (info.menuItemId !== MENU_ID && info.menuItemId !== DRIFT_MENU_ID) return;

  const targetWindowId = tab && typeof tab.windowId === "number" ? tab.windowId : null;

  // Call sidePanel.open synchronously inside the user-gesture handler BEFORE any async work
  if (targetWindowId !== null && chrome.sidePanel && chrome.sidePanel.open) {
    chrome.sidePanel.open({ windowId: targetWindowId }).catch(() => {});
  }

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
