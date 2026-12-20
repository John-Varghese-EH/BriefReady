const STORAGE_KEY = "briefready_ext_pending_text";
const MODE_KEY = "briefready_ext_pending_mode";
const URL_KEY = "briefready_ext_app_url";
const BASELINE_KEY = "briefready_ext_baseline_text";
const THEME_KEY = "briefready_ext_theme";

const SAMPLE_BRIEF = `Hi, we run Aurora Weddings and want a clean, sleek, dynamic website showcasing our planning and decor work with full creative flexibility to win clients. Need it in the next 3 days (by December 23) plus iOS and Android apps. Budget is around ₹25,000.

UI: Hero Payout Card, Upcoming Activity Feed, Edge-to-Edge Photo Carousel.
Colors: Primary #D95D39, Pressed #B84726, Accent #1E4D3B, Surface #F8F7F4, Success #16A34A.
Fonts: Plus Jakarta Sans (Bold 700), Inter (Regular 400).
Features: fast login, real-time booking alerts, earnings dashboard, Razorpay checkout.
Assets draft at https://figma.com/file/aurora-v1, logos coming this week.

Contact: Aarav Mehta
Phone: +91 98765 43210
Email: aarav@auroraweddings.in
Address: 42 MG Road, Indiranagar, Bengaluru 560038`;

const VAGUE_RULES = [
  { term: "modern", reason: "Subjective visual term without reference links." },
  { term: "clean", reason: "Subjective visual term without layout examples." },
  { term: "attractive", reason: "Subjective aesthetic term without design references." },
  { term: "really good", reason: "Unmeasurable quality expectation." },
  { term: "simple", reason: "Minimizing term that can hide complex flows." },
  { term: "full flexibility", reason: "Open-ended scope without revision limits." },
  { term: "dynamic website", reason: "Implies CMS/backend/database architecture." },
  { term: "mobile friendly", reason: "Breakpoints and mobile flows not specified." },
  { term: "online ordering", reason: "Implies cart, inventory, and payment flow." },
  { term: "booking alerts", reason: "Implies notifications and scheduling backend." },
  { term: "real-time", reason: "Requires websockets/polling and extra infra." },
  { term: "dashboard", reason: "Requires auth, metrics schema, and UI views." },
  { term: "razorpay", reason: "Third-party payment integration needs API ownership." },
  { term: "stripe", reason: "Third-party payment integration needs API ownership." },
  { term: "asap", reason: "Unanchored deadline without a calendar date." },
  { term: "next week", reason: "Relative deadline without milestone sign-off." },
  { term: "next month", reason: "Relative deadline without a calendar date." },
  { term: "by friday", reason: "Compressed deadline without dependency confirmation." },
  { term: "you handle", reason: "Unowned content/copy responsibility." },
  { term: "etc", reason: "Open-ended scope list." },
];

const EMAIL_RE = /(?<![A-Z0-9._%+-])[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>()]+/gi;
const PHONE_RE = /(?<!\d)(?:\+\d{1,3}[\s.-]?(?:\(?\d{1,4}\)?[\s.-]?){2,4}\d{2,5}|\(\d{3}\)[\s.-]?\d{3}[\s.-]?\d{4}|\d{3}[\s.-]\d{3}[\s.-]\d{4}|\d{5}[\s.-]\d{5,6}|\d{10})(?!\d)/g;
const ADDRESS_RE = /(?:(?:^|\n)[ \t]*(?:(?:shipping|billing|office|postal|mailing|home|street)[ \t]+)?address|\b(?:shipping|billing|office|postal|mailing|home|street)[ \t]+address)[ \t]*[:=-][ \t]*([^\n]{6,})/gi;
const COLOR_RE = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b|\b(?:rgba?|hsla?|oklch)\(\s*[\d.,%+\-\s/a-z]{3,48}\)/gi;
const FONT_DECL_RE = /\b(?:font(?:-family)?|typeface)\s*[:=]\s*['"]?([A-Za-z][A-Za-z0-9\s-]{1,32}?)(?=['"\n,;/()]|$)/gi;
const FONT_SUFFIX_RE = /\b(?:(?:[A-Z][A-Za-z0-9-]*\s+){0,2}(?:Sans|Serif|Mono|Display|Grotesk|Neue|Inter|Roboto|Poppins|Montserrat|Satoshi|Manrope|Outfit|Geist))\b/g;

function detectPiiSpans(text) {
  const spans = [];
  if (text.includes("@")) {
    for (const m of text.matchAll(EMAIL_RE)) {
      if (m.index !== undefined) {
        spans.push({ kind: "Email", value: m[0], tokenPrefix: "EMAIL", start: m.index, end: m.index + m[0].length });
      }
    }
  }
  for (const m of text.matchAll(URL_RE)) {
    if (m.index !== undefined) {
      const cleaned = m[0].replace(/[.,;:!?'"`]+$/, "");
      if (cleaned.length >= 4) {
        spans.push({ kind: "Link", value: cleaned, tokenPrefix: "URL", start: m.index, end: m.index + cleaned.length });
      }
    }
  }
  for (const m of text.matchAll(PHONE_RE)) {
    if (m.index !== undefined) {
      const raw = m[0];
      const digits = raw.replace(/\D/g, "");
      const hasPlus = raw.startsWith("+");
      const before = text.slice(Math.max(0, m.index - 10), m.index);
      const isCurrency = /[₹$€£¥]\s*$/.test(before) || (!hasPlus && /^\d+000\s*-\s*\d+000$/.test(raw));
      if (!isCurrency && digits.length <= 15 && (hasPlus ? digits.length >= 8 : digits.length >= 10)) {
        spans.push({ kind: "Phone", value: raw, tokenPrefix: "PHONE", start: m.index, end: m.index + raw.length });
      }
    }
  }
  for (const m of text.matchAll(ADDRESS_RE)) {
    const val = m[1] ? m[1].trim() : "";
    if (m.index !== undefined && val && !/^\[(?:ADDRESS|EMAIL|PHONE|URL)_\d+\]$/i.test(val)) {
      const valOffset = m[0].lastIndexOf(val);
      if (valOffset >= 0) {
        const start = m.index + valOffset;
        spans.push({ kind: "Address", value: val, tokenPrefix: "ADDRESS", start, end: start + val.length });
      }
    }
  }
  return spans;
}

function detectPiiItems(text) {
  const seen = new Set();
  return detectPiiSpans(text).filter((item) => {
    if (seen.has(item.value)) return false;
    seen.add(item.value);
    return true;
  });
}

function maskTextWithAllowlist(text, enabled, allowedSet) {
  if (!enabled) return { masked: text, count: 0, items: [] };
  const allSpans = detectPiiSpans(text);
  const items = detectPiiItems(text);

  // Span-based non-overlapping replacement (filter allowlist BEFORE deduplication)
  const filtered = allSpans
    .filter((s) => !allowedSet.has(s.value))
    .sort((a, b) => (a.start !== b.start ? a.start - b.start : b.end - a.end));

  const nonOverlapping = [];
  let lastEnd = 0;
  for (const s of filtered) {
    if (s.start >= lastEnd) {
      nonOverlapping.push(s);
      lastEnd = s.end;
    }
  }

  let masked = "";
  let cursor = 0;
  let count = 0;
  const counters = { EMAIL: 0, URL: 0, PHONE: 0, ADDRESS: 0 };
  for (const s of nonOverlapping) {
    let token;
    do {
      counters[s.tokenPrefix] += 1;
      token = `[${s.tokenPrefix}_${counters[s.tokenPrefix]}]`;
    } while (text.includes(token));
    masked += text.slice(cursor, s.start) + token;
    cursor = s.end;
    count += 1;
  }
  masked += text.slice(cursor);
  return { masked, count, items };
}

function extractDesign(text) {
  const colors = Array.from(new Set((text.match(COLOR_RE) || []).map((c) => (c.startsWith("#") ? c.toUpperCase() : c))));
  const fonts = new Set();
  for (const m of text.matchAll(FONT_DECL_RE)) {
    if (m[1]) fonts.add(m[1].trim());
  }
  for (const m of text.matchAll(FONT_SUFFIX_RE)) {
    if (m[0] && m[0].length >= 3) fonts.add(m[0].trim());
  }
  return { colors, fonts: Array.from(fonts).slice(0, 8) };
}

function runAudit(text) {
  const lower = text.toLowerCase();
  const risks = VAGUE_RULES.filter((r) => lower.includes(r.term));
  const design = extractDesign(text);
  const hasDeliverable = /\b(?:website|web app|mobile app|landing page|dashboard|store|marketplace|redesign|portal)\b/i.test(text);
  const hasFeatures = /\b(?:ordering|checkout|booking|payment|login|auth|dashboard|notifications|razorpay|stripe|real-time)\b/i.test(text);
  const hasAssets = /\b(?:figma|assets|logos|brand|client provides)\b/i.test(text);
  const hasDate = /\b(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}|\d{4}-\d{2}-\d{2})\b/i.test(text);
  const hasVagueDate = /\b(?:asap|next week|next month|tomorrow|by friday|next \d+ days)\b/i.test(text);
  const hasBudget = /(?:₹|\$|€|£|rs\.?|inr|usd|rupees|lakhs|budget|rate)/i.test(text);
  const hasDod = /\b(?:\d+\s+revisions?|sign-?off|qa|acceptance|warranty)\b/i.test(text);

  const hasDetailedFeatures = hasFeatures && !/\b(?:etc|and more|full flexibility|simple)\b/i.test(text);
  const pillars = [
    { name: "Deliverables", weight: 20, state: hasDeliverable ? (lower.includes("simple") ? "warn" : "ok") : "miss", label: hasDeliverable ? (lower.includes("simple") ? "Unclear" : "Found") : "Missing" },
    { name: "Features", weight: 20, state: hasDetailedFeatures ? "ok" : (hasFeatures ? "warn" : "miss"), label: hasDetailedFeatures ? "Found" : (hasFeatures ? "Unclear" : "Missing") },
    { name: "Assets", weight: 15, state: hasAssets && !lower.includes("you handle") ? "ok" : (lower.includes("you handle") ? "warn" : "miss"), label: hasAssets && !lower.includes("you handle") ? "Found" : (lower.includes("you handle") ? "Unclear" : "Missing") },
    { name: "Deadline", weight: 15, state: hasDate ? "ok" : (hasVagueDate ? "warn" : "miss"), label: hasDate ? "Found" : (hasVagueDate ? "Unclear" : "Missing") },
    { name: "Budget", weight: 15, state: hasBudget ? "ok" : "miss", label: hasBudget ? "Found" : "Missing" },
    { name: "Done Def.", weight: 15, state: hasDod ? "ok" : "miss", label: hasDod ? "Found" : "Missing" },
  ];

  let score = 0;
  for (const p of pillars) {
    if (p.state === "ok") score += p.weight;
    else if (p.state === "warn") score += Math.round(p.weight * 0.45);
  }
  score = Math.min(100, Math.max(0, score));
  const verdict = score >= 75 ? "Safe to Quote" : score >= 45 ? "Conditional Estimate" : "Do Not Quote Yet";
  const summary = `${risks.length} risk ${risks.length === 1 ? "phrase" : "phrases"} flagged across 6 pillars.${design.colors.length || design.fonts.length ? ` Found ${design.colors.length} color and ${design.fonts.length} font tokens.` : ""}`;

  return { score, verdict, summary, pillars, risks, design };
}

function runDrift(baseline, followUp) {
  const baseLower = baseline.toLowerCase();
  const items = [];
  for (const r of VAGUE_RULES) {
    if (followUp.toLowerCase().includes(r.term) && !baseLower.includes(r.term)) {
      items.push({ term: r.term, reason: r.reason, high: ["razorpay", "stripe", "real-time", "dashboard", "by friday", "online ordering"].includes(r.term) });
    }
  }
  const baseDesign = extractDesign(baseline);
  const nextDesign = extractDesign(followUp);
  for (const c of nextDesign.colors) {
    if (!baseDesign.colors.includes(c)) items.push({ term: c, reason: "New color token added after baseline.", high: false });
  }
  for (const f of nextDesign.fonts) {
    if (!baseDesign.fonts.includes(f)) items.push({ term: f, reason: "New font requested after baseline.", high: false });
  }
  const highCount = items.filter((i) => i.high).length;
  const buffer = Math.min(60, highCount * 15 + (items.length - highCount) * 6);
  const verdict = highCount > 0 ? "Change Order Required" : items.length > 0 ? "Minor Clarification" : "No Drift Detected";
  return { items, verdict, buffer };
}

function toBase64Url(input) {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const el = (id) => document.getElementById(id);
const scrollContainer = el("main-scroll");
const sectionSource = el("section-source");
const sectionAudit = el("section-audit");
const auditEmpty = el("audit-empty");
const auditPanel = el("audit-panel");
const inputEl = el("message-input");
const countEl = el("char-count");
const piiToggleEl = el("pii-toggle");
const piiBarEl = el("pii-bar");
const piiSummaryEl = el("pii-summary");
const piiReviewBtn = el("pii-review-btn");
const piiListEl = el("pii-list");
const jumpSourceBtn = el("jump-source-btn");
const jumpAuditBtn = el("jump-audit-btn");
const dockActionBtn = el("dock-action-btn");
const modeAuditBtn = el("mode-audit-btn");
const modeDriftBtn = el("mode-drift-btn");
const auditContent = el("audit-content");
const driftContent = el("drift-content");
const settingsBtn = el("settings-btn");
const settingsDrawer = el("settings-drawer");
const appUrlEl = el("app-url");
const themeBtn = el("theme-btn");

let activeMode = "audit";
let baselineText = "";
let piiReviewOpen = false;
const allowedPii = new Set();
let latestAudit = null;
let latestDrift = null;

function applyTheme(mode) {
  document.documentElement.setAttribute("data-theme", mode);
  chrome.storage.local.set({ [THEME_KEY]: mode });
}

function setMode(nextMode) {
  activeMode = nextMode;
  auditContent.classList.toggle("hidden", nextMode !== "audit");
  driftContent.classList.toggle("hidden", nextMode !== "drift");
  modeAuditBtn.classList.toggle("active", nextMode === "audit");
  modeDriftBtn.classList.toggle("active", nextMode === "drift");
  modeAuditBtn.setAttribute("aria-selected", String(nextMode === "audit"));
  modeDriftBtn.setAttribute("aria-selected", String(nextMode === "drift"));
  updateDockAction();
}

function updateDockAction() {
  const hasText = inputEl.value.trim().length > 0;
  dockActionBtn.disabled = !hasText;
  if (!hasText) {
    dockActionBtn.textContent = "Audit Brief";
    return;
  }
  const nearAudit = scrollContainer.scrollTop > sectionSource.offsetHeight * 0.55;
  jumpSourceBtn.classList.toggle("active", !nearAudit);
  jumpAuditBtn.classList.toggle("active", nearAudit);
  if (nearAudit) {
    dockActionBtn.textContent = activeMode === "drift" ? "Copy Order" : "Copy WA";
  } else {
    dockActionBtn.textContent = "Audit Brief";
  }
}

function scrollToAudit() {
  renderAll();
  if (!inputEl.value.trim()) return;
  sectionAudit.scrollIntoView({ behavior: "smooth", block: "start" });
  setTimeout(updateDockAction, 350);
}

function renderPiiBar() {
  const text = inputEl.value.slice(0, 8000);
  const res = maskTextWithAllowlist(text, piiToggleEl.checked, allowedPii);
  if (!piiToggleEl.checked || res.items.length === 0) {
    piiBarEl.classList.add("hidden");
    piiListEl.classList.add("hidden");
    return res;
  }
  piiBarEl.classList.remove("hidden");
  const allowedCount = res.items.length - res.count;
  piiSummaryEl.textContent = `${res.count} masked locally${allowedCount > 0 ? ` · ${allowedCount} allowed` : ""}`;
  piiReviewBtn.textContent = piiReviewOpen ? "Hide" : "Review";

  piiListEl.classList.toggle("hidden", !piiReviewOpen);
  piiListEl.innerHTML = "";
  for (const item of res.items) {
    const row = document.createElement("div");
    row.className = "pii-row";
    const val = document.createElement("span");
    val.className = "pii-val";
    val.textContent = `${item.kind}: ${item.value}`;
    const btn = document.createElement("button");
    btn.type = "button";
    const isAllowed = allowedPii.has(item.value);
    btn.className = `pii-toggle-pill${isAllowed ? " allowed" : ""}`;
    btn.textContent = isAllowed ? "Allowed" : "Masked";
    btn.addEventListener("click", () => {
      if (allowedPii.has(item.value)) allowedPii.delete(item.value);
      else allowedPii.add(item.value);
      renderAll();
    });
    row.appendChild(val);
    row.appendChild(btn);
    piiListEl.appendChild(row);
  }
  return res;
}

function renderAll() {
  const text = inputEl.value.slice(0, 8000);
  countEl.textContent = `${text.length}/8000`;
  renderPiiBar();
  updateDockAction();

  if (!text.trim()) {
    latestAudit = null;
    latestDrift = null;
    auditEmpty.classList.remove("hidden");
    auditPanel.classList.add("hidden");
    return;
  }

  auditEmpty.classList.add("hidden");
  auditPanel.classList.remove("hidden");

  latestAudit = runAudit(text);
  el("score-value").textContent = `${latestAudit.score}%`;
  el("verdict-text").textContent = latestAudit.verdict;
  el("meter-fill").style.width = `${latestAudit.score}%`;
  el("summary-text").textContent = latestAudit.summary;
  el("risk-count").textContent = String(latestAudit.risks.length);

  const pillarsEl = el("pillars-grid");
  pillarsEl.innerHTML = "";
  for (const p of latestAudit.pillars) {
    const cell = document.createElement("div");
    cell.className = "pillar-cell";
    const name = document.createElement("span");
    name.className = "pillar-name";
    name.textContent = p.name;
    const state = document.createElement("span");
    state.className = `pillar-state ${p.state}`;
    state.textContent = p.label;
    cell.appendChild(name);
    cell.appendChild(state);
    pillarsEl.appendChild(cell);
  }

  const tokensCard = el("tokens-card");
  const colorsRow = el("colors-row");
  const fontsRow = el("fonts-row");
  colorsRow.innerHTML = "";
  fontsRow.innerHTML = "";
  if (latestAudit.design.colors.length > 0 || latestAudit.design.fonts.length > 0) {
    tokensCard.classList.remove("hidden");
    for (const c of latestAudit.design.colors.slice(0, 10)) {
      const chip = document.createElement("span");
      chip.className = "chip";
      const sw = document.createElement("span");
      sw.className = "swatch";
      sw.style.backgroundColor = c;
      chip.appendChild(sw);
      chip.appendChild(document.createTextNode(c));
      colorsRow.appendChild(chip);
    }
    for (const f of latestAudit.design.fonts.slice(0, 6)) {
      const chip = document.createElement("span");
      chip.className = "chip";
      chip.textContent = `Aa ${f}`;
      fontsRow.appendChild(chip);
    }
  } else {
    tokensCard.classList.add("hidden");
  }

  const riskList = el("risk-list");
  riskList.innerHTML = "";
  if (latestAudit.risks.length === 0) {
    const li = document.createElement("li");
    li.className = "risk-item safe";
    li.textContent = "No common ambiguity triggers detected.";
    riskList.appendChild(li);
  } else {
    for (const r of latestAudit.risks.slice(0, 8)) {
      const li = document.createElement("li");
      li.className = "risk-item";
      li.textContent = `"${r.term}": ${r.reason}`;
      riskList.appendChild(li);
    }
  }

  latestDrift = runDrift(baselineText, text);
  el("drift-verdict").textContent = baselineText ? latestDrift.verdict : "Pin Baseline First";
  const bufEl = el("drift-buffer");
  if (baselineText && latestDrift.buffer > 0) {
    bufEl.classList.remove("hidden");
    bufEl.textContent = `+${latestDrift.buffer}%`;
  } else {
    bufEl.classList.add("hidden");
  }
  const driftList = el("drift-list");
  driftList.innerHTML = "";
  if (!baselineText) {
    el("drift-note").textContent = "Click Pin as Drift Baseline in the message card above, then paste a follow-up message to compare.";
  } else if (latestDrift.items.length === 0) {
    el("drift-note").textContent = "No new out-of-scope additions detected against your pinned baseline.";
  } else {
    el("drift-note").textContent = `Found ${latestDrift.items.length} addition(s) outside your pinned baseline.`;
    for (const item of latestDrift.items.slice(0, 8)) {
      const li = document.createElement("li");
      li.className = `risk-item${item.high ? " high" : ""}`;
      li.textContent = `"${item.term}": ${item.reason}`;
      driftList.appendChild(li);
    }
  }
}

const copyTimers = new WeakMap();

async function copyTextWithFeedback(triggerBtn, body) {
  try {
    await navigator.clipboard.writeText(body);
    if (!triggerBtn.dataset.origLabel) {
      triggerBtn.dataset.origLabel = triggerBtn.textContent || "Copy";
    }
    triggerBtn.textContent = "Copied!";
    const existingTimer = copyTimers.get(triggerBtn);
    if (existingTimer) clearTimeout(existingTimer);
    const timer = setTimeout(() => {
      triggerBtn.textContent = triggerBtn.dataset.origLabel || "Copy";
      copyTimers.delete(triggerBtn);
      updateDockAction();
    }, 1400);
    copyTimers.set(triggerBtn, timer);
  } catch {
    // Ignore clipboard rejection in restricted contexts
  }
}

async function copyWaQuestions(triggerBtn) {
  if (!latestAudit) return;
  const qs = latestAudit.risks.slice(0, 5).map((r, i) => `${i + 1}. Can you clarify "${r.term}"? (${r.reason})`);
  const body = qs.length > 0
    ? `Hi! Thanks for sharing your requirements. Before I finalize the quote, could you confirm:\n\n${qs.join("\n")}\n\nOnce confirmed, I will share the final estimate.`
    : "Hi! Thanks for sharing your requirements. Could you confirm your exact deadline, budget cap, and revision policy?";
  await copyTextWithFeedback(triggerBtn, body);
}

async function copyChangeOrder(triggerBtn) {
  if (!latestDrift) return;
  const lines = latestDrift.items.slice(0, 6).map((i, idx) => `${idx + 1}. "${i.term}": ${i.reason}`);
  const body = lines.length > 0
    ? `Hi! Thanks for the update. To keep our schedule and quote on track, I flagged a few additions outside our baseline:\n\n${lines.join("\n")}\n\nHappy to include these as a Change Order (+${latestDrift.buffer}% buffer). Would you like a revised quote?`
    : "Hi! Reviewed your update and everything aligns with our agreed baseline.";
  await copyTextWithFeedback(triggerBtn, body);
}

scrollContainer.addEventListener("scroll", updateDockAction, { passive: true });
inputEl.addEventListener("input", renderAll);
piiToggleEl.addEventListener("change", renderAll);
piiReviewBtn.addEventListener("click", () => {
  piiReviewOpen = !piiReviewOpen;
  renderPiiBar();
});

jumpSourceBtn.addEventListener("click", () => {
  sectionSource.scrollIntoView({ behavior: "smooth", block: "start" });
});
jumpAuditBtn.addEventListener("click", scrollToAudit);
el("run-audit-btn").addEventListener("click", scrollToAudit);

modeAuditBtn.addEventListener("click", () => setMode("audit"));
modeDriftBtn.addEventListener("click", () => setMode("drift"));

dockActionBtn.addEventListener("click", () => {
  const nearAudit = scrollContainer.scrollTop > sectionSource.offsetHeight * 0.55;
  if (!nearAudit) {
    scrollToAudit();
  } else if (activeMode === "drift") {
    void copyChangeOrder(dockActionBtn);
  } else {
    void copyWaQuestions(dockActionBtn);
  }
});

el("copy-wa-inline-btn").addEventListener("click", (e) => {
  void copyWaQuestions(e.currentTarget);
});

el("copy-change-order-btn").addEventListener("click", (e) => {
  void copyChangeOrder(e.currentTarget);
});

settingsBtn.addEventListener("click", () => {
  settingsDrawer.classList.toggle("hidden");
});

themeBtn.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme") || "light";
  applyTheme(current === "dark" ? "light" : "dark");
});

appUrlEl.addEventListener("change", () => {
  chrome.storage.local.set({ [URL_KEY]: appUrlEl.value.trim() });
});

el("paste-btn").addEventListener("click", async () => {
  try {
    const t = await navigator.clipboard.readText();
    if (t) {
      allowedPii.clear();
      inputEl.value = t.slice(0, 8000);
      scrollToAudit();
    }
  } catch {
    inputEl.focus();
  }
});

el("grab-selection-btn").addEventListener("click", async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id && chrome.scripting) {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => (window.getSelection ? String(window.getSelection()) : ""),
      });
      const selected = results && results[0] && results[0].result ? String(results[0].result).trim() : "";
      if (selected) {
        allowedPii.clear();
        inputEl.value = selected.slice(0, 8000);
        scrollToAudit();
        return;
      }
    }
  } catch {
    // Fallback to clipboard below
  }
  try {
    const t = await navigator.clipboard.readText();
    if (t) {
      allowedPii.clear();
      inputEl.value = t.slice(0, 8000);
      scrollToAudit();
    }
  } catch {
    inputEl.focus();
  }
});

el("sample-btn").addEventListener("click", () => {
  allowedPii.clear();
  inputEl.value = SAMPLE_BRIEF;
  scrollToAudit();
});

el("clear-btn").addEventListener("click", () => {
  inputEl.value = "";
  allowedPii.clear();
  renderAll();
  sectionSource.scrollIntoView({ behavior: "smooth", block: "start" });
});

el("save-baseline-btn").addEventListener("click", (e) => {
  const val = inputEl.value.trim();
  if (!val) return;
  baselineText = val.slice(0, 8000);
  chrome.storage.local.set({ [BASELINE_KEY]: baselineText });
  const btn = e.currentTarget;
  btn.textContent = "Baseline Pinned";
  setTimeout(() => {
    btn.textContent = "Pin as Drift Baseline";
  }, 1500);
  renderAll();
});

el("open-full-btn").addEventListener("click", () => {
  const text = inputEl.value.slice(0, 8000);
  if (!text.trim()) return;
  const rawUrl = (appUrlEl.value.trim() || "https://briefready.zekoylabs.cv/workspace").replace(/#.*$/, "");
  let safeUrl = "https://briefready.zekoylabs.cv/workspace";
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      safeUrl = parsed.toString().replace(/#.*$/, "");
    }
  } catch {
    // Fallback to default canonical workspace URL
  }
  const piiRes = maskTextWithAllowlist(text, piiToggleEl.checked, allowedPii);
  chrome.tabs.create({ url: `${safeUrl}#import=${toBase64Url(piiRes.masked)}` });
});

function consumePendingSelection(text, mode) {
  if (!text) return;
  allowedPii.clear();
  inputEl.value = String(text).slice(0, 8000);
  const requestedMode = mode === "drift" ? "drift" : "audit";
  chrome.storage.local.remove([STORAGE_KEY, MODE_KEY]);
  setMode(requestedMode);
  scrollToAudit();
}

chrome.storage.local.get([STORAGE_KEY, MODE_KEY, URL_KEY, BASELINE_KEY, THEME_KEY], (data) => {
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(data[THEME_KEY] || (prefersDark ? "dark" : "light"));

  if (data[URL_KEY]) appUrlEl.value = data[URL_KEY];
  if (data[BASELINE_KEY]) {
    baselineText = data[BASELINE_KEY];
  }
  if (data[STORAGE_KEY]) {
    consumePendingSelection(data[STORAGE_KEY], data[MODE_KEY]);
  } else {
    renderAll();
  }
});

// React immediately when user invokes context menu while Side Panel is already open
if (chrome.storage && chrome.storage.onChanged) {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    const pendingText = changes[STORAGE_KEY] && changes[STORAGE_KEY].newValue;
    if (pendingText) {
      const pendingMode = changes[MODE_KEY] && changes[MODE_KEY].newValue;
      consumePendingSelection(pendingText, pendingMode);
    }
  });
}
