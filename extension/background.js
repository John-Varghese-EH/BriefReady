const MENU_ID = "briefready-audit-selection";
const DRIFT_MENU_ID = "briefready-drift-selection";
const STORAGE_KEY = "briefready_ext_pending_text";
const MODE_KEY = "briefready_ext_pending_mode";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Audit with BriefReady",
      contexts: ["selection"],
    });
    chrome.contextMenus.create({
      id: DRIFT_MENU_ID,
      title: "Check Scope Drift with BriefReady",
      contexts: ["selection"],
    });
  });

  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch(() => {});
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!info.selectionText) return;
  if (info.menuItemId !== MENU_ID && info.menuItemId !== DRIFT_MENU_ID) return;

  // Call sidePanel.open synchronously inside the user-gesture handler BEFORE any await
  if (tab && tab.windowId && chrome.sidePanel && chrome.sidePanel.open) {
    chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
  }

  chrome.storage.local
    .set({
      [STORAGE_KEY]: info.selectionText.slice(0, 8000),
      [MODE_KEY]: info.menuItemId === DRIFT_MENU_ID ? "drift" : "audit",
    })
    .catch(() => {});
});
