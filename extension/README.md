# BriefReady Browser Extension (Manifest V3 Side Panel)

Audit raw client chats right inside **WhatsApp Web**, **Gmail**, **Slack**, **Upwork**, or **Fiverr** without switching tabs.

## Privacy & Permissions
- Minimal permissions only: `activeTab`, `scripting`, `sidePanel` (Chromium) / `sidebar_action` (Firefox), `contextMenus`, `storage`.
- Zero `<all_urls>` access, zero background tracking, zero server uploads.
- Masks emails, phone numbers, URLs, and labeled addresses locally before handing off to `/workspace`.

## Install
- **Microsoft Edge Add-ons**: https://microsoftedge.microsoft.com/addons/detail/briefready/dbpmgmbkcjlnfnembeejmhmpijjgjajf

### Install Locally (Chrome / Edge / Brave)
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select this `extension/` folder.
3. Highlight any client message in WhatsApp Web or Gmail, right-click, and choose **Audit with BriefReady** (or click the toolbar icon).
4. Click **Open Full Audit** to open `/workspace#import=...` with the scrubbed text pre-loaded.
