const PENDING_KEY = "briefready_ext_pending_selection";
const LEGACY_STORAGE_KEY = "briefready_ext_pending_text";
const LEGACY_MODE_KEY = "briefready_ext_pending_mode";
const URL_KEY = "briefready_ext_app_url";
const BASELINE_KEY = "briefready_ext_baseline_text";
const THEME_KEY = "briefready_ext_theme";
const DEFAULT_WORKSPACE_URL = "https://briefready.zekoylabs.cv/workspace";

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
  { term: "modern", reason: "Subjective visual term without reference links.", high: false },
  { term: "clean", reason: "Subjective visual term without layout examples.", high: false },
  { term: "sleek", reason: "Subjective visual term without reference links.", high: false },
  { term: "attractive", reason: "Subjective aesthetic term without design references.", high: false },
  { term: "really good", reason: "Unmeasurable quality expectation.", high: false },
  { term: "simple", reason: "Minimizing term that can hide complex flows.", high: false },
  { term: "full flexibility", reason: "Open-ended scope without revision limits.", high: false },
  { term: "full creative flexibility", reason: "Open-ended creative scope without revision caps.", high: false },
  { term: "dynamic website", reason: "Implies CMS/backend/database architecture.", high: true },
  { term: "mobile friendly", reason: "Breakpoints and mobile flows not specified.", high: false },
  { term: "online ordering", reason: "Implies cart, inventory, and payment flow.", high: true },
  { term: "booking alerts", reason: "Implies notifications and scheduling backend.", high: true },
  { term: "real-time", reason: "Requires websockets/polling and extra infra.", high: true },
  { term: "dashboard", reason: "Requires auth, metrics schema, and UI views.", high: true },
  { term: "razorpay", reason: "Third-party payment integration needs API ownership.", high: true },
  { term: "stripe", reason: "Third-party payment integration needs API ownership.", high: true },
  { term: "asap", reason: "Unanchored deadline without a calendar date.", high: false },
  { term: "next week", reason: "Relative deadline without milestone sign-off.", high: false },
  { term: "next month", reason: "Relative deadline without a calendar date.", high: false },
  { term: "by friday", reason: "Compressed deadline without dependency confirmation.", high: true },
  { term: "you handle", reason: "Unowned content/copy responsibility.", high: false },
  { term: "etc", reason: "Open-ended scope list.", high: false },
  { term: "kal tak", reason: "Compressed Hinglish relative deadline without calendar date.", high: true },
  { term: "parso", reason: "Relative Hinglish timeline without milestone sign-off.", high: true },
  { term: "fatafat", reason: "Urgent Hinglish request without confirmed schedule.", high: true },
  { term: "turant", reason: "Immediate Hinglish timeline without scope lock.", high: true },
  { term: "same to same", reason: "Product comparison without exact Phase 1 screen list.", high: false },
  { term: "swiggy jaisa", reason: "Marketplace analogy hiding multi-role architecture.", high: true },
  { term: "zomato jaisa", reason: "Marketplace analogy hiding real-time logistics scope.", high: true },
  { term: "amazon jaisa", reason: "Enterprise e-commerce comparison without MVP boundaries.", high: true },
  { term: "ekdum simple", reason: "Hinglish minimizing phrase concealing unpriced complexity.", high: false },
  { term: "bas chota sa", reason: "Hinglish minimizing phrase concealing extra screens.", high: false },
  { term: "wagera", reason: "Open-ended Hinglish scope list.", high: false },
  { term: "aap dekh lo", reason: "Unowned copy, asset, or product decision.", high: false },
  { term: "baad mein dekhenge", reason: "Deferred decision that can stall delivery.", high: false },
  { term: "thoda sasta", reason: "Commercial pricing pressure before scope lock.", high: false },
  { term: "kam budget", reason: "Tight budget risk relative to requested scope.", high: true },
  { term: "baad mein pay", reason: "Deferred payment risk without milestone guarantee.", high: true },
  { term: "pehle demo bana do", reason: "Unpaid pre-work risk before contract commitment.", high: true },
  { term: "upi payment", reason: "Requires Indian payment gateway credentials and compliance.", high: true },
  { term: "gst billing", reason: "Requires GST tax rules, HSN codes, and PDF invoice logic.", high: true },
  { term: "whatsapp bot", reason: "Requires Meta Business API approval and webhook infra.", high: true },
  { term: "vendor panel", reason: "Requires multi-role auth and vendor portal views.", high: true },
];

const FEATURE_DRIFT_TERMS = [
  "booking system",
  "booking engine",
  "appointment scheduling",
  "authentication",
  "auth",
  "login",
  "signup",
  "sso",
  "oauth",
  "admin panel",
  "role-based",
  "multi-vendor",
  "marketplace",
  "multi-tenant",
  "chat",
  "live chat",
  "messaging",
  "notifications",
  "push notifications",
  "payments",
  "payment gateway",
  "checkout",
  "subscription",
  "billing",
  "invoicing",
  "analytics",
  "reporting",
  "cms",
  "blog",
  "calendar",
  "scheduling",
  "multi-language",
  "i18n",
  "webhooks",
  "api integration",
  "mobile app",
  "ios",
  "android",
  "offline mode",
  "chatbot",
  "ai assistant",
  "geolocation",
  "inventory",
  "shipping",
  "order tracking",
  "role-based access",
  "search",
  "filters",
  "file uploads",
  "file upload",
];

const INTEGRATION_RE =
  /\b(?:razorpay|stripe|paypal|whatsapp|figma|erp|crm|shopify|wordpress|firebase|supabase|google maps|twilio|slack|zapier|hubspot|mailchimp|notion|airtable|analytics|amplitude|mixpanel|sentry|posthog|segment|datadog|clerk|auth0|resend|sendgrid|algolia|intercom|zendesk|linear|jira|github|aws|cloudflare)\b/gi;

const MINIMIZER_RE =
  /\b(?:small change|quick tweak|tiny tweak|just add|just one more|minor addition|quick addition|easy fix|also add|can you also|one small thing|while you're at it)\b/gi;

const MONTH_MAP = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const MONTH_NAMES =
  "(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)";

const CALENDAR_DATE_RE = new RegExp(
  `\\b(?:(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_NAMES})(?:,?\\s+(\\d{4}))?|(${MONTH_NAMES})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?|(\\d{4})-(\\d{2})-(\\d{2})|(\\d{1,2})[/-](\\d{1,2})[/-](\\d{2,4}))\\b`,
  "gi"
);

const BUDGET_UNIT = "(?:k|lakh|lakhs|lac|lacs|cr|crore|crores|thousand|hazaar|hazar|million|m)\\b";
const BUDGET_CUR_PREFIX = "(?:₹|\\$|€|£|\\b(?:rs\\.?|inr|usd|eur|gbp)\\b)";
const BUDGET_CUR_SUFFIX =
  "(?:\\b(?:rupees|rupee|rupaye|rupay|rs\\.?|inr|dollars|dollar|usd|euros|euro|eur|pounds|pound|gbp)\\b|\\/-)";
const RATE_SUFFIX =
  "(?:\\s?(?:\\/\\s*(?:hr|hour|day|mo|month|wk|week|project)|per\\s+(?:hour|day|month|week))\\b)?";

const BUDGET_RANGE_RE = new RegExp(
  `(?<![\\d,])(?:${BUDGET_CUR_PREFIX}\\s?)?\\d+(?:,\\d{2,3})*(?:\\.\\d+)?(?:\\s?${BUDGET_UNIT})?\\s*(?:-|to)\\s*(?:${BUDGET_CUR_PREFIX}\\s?)?\\d+(?:,\\d{2,3})*(?:\\.\\d+)?(?:\\s?${BUDGET_UNIT})?(?:\\s*${BUDGET_CUR_SUFFIX})?${RATE_SUFFIX}`,
  "gi"
);

const BUDGET_SINGLE_RE = new RegExp(
  `(?:${BUDGET_CUR_PREFIX}\\s?\\d+(?:,\\d{2,3})*(?:\\.\\d+)?(?:\\s?${BUDGET_UNIT})?${RATE_SUFFIX}|(?<![\\d,])\\d+(?:,\\d{2,3})*(?:\\.\\d+)?(?:\\s?${BUDGET_UNIT})?\\s*${BUDGET_CUR_SUFFIX}${RATE_SUFFIX}|(?<![\\d,])\\d+(?:,\\d{2,3})*(?:\\.\\d+)?\\s?(?:lakh|lakhs|lac|lacs|cr|crore|crores|thousand|hazaar|hazar|million)\\b${RATE_SUFFIX})`,
  "gi"
);

const BUDGET_CONTEXT_BARE_RE = new RegExp(
  `\\b(?:budget|price|cost|spend|cap|quote|estimate|fee|fees|retainer|pricing)(?:\\s+(?:is|hai|around|roughly|lagbhag|karib|kareeb|aas\\s+paas|motamoti|approx(?:imately)?|of|under|max|up\\s+to|to)){0,2}\\s*[:=]?\\s*(\\d+(?:,\\d{2,3})*(?:\\.\\d+)?(?:\\s?${BUDGET_UNIT})?${RATE_SUFFIX})`,
  "gi"
);

const BUDGET_SHORTHAND_RE = new RegExp(
  `(?<![\\d,])(?:\\d+(?:,\\d{2,3})*(?:\\.\\d+)?\\s?(?:k|m)\\b|\\d{1,3}(?:,\\d{2,3})+)${RATE_SUFFIX}`,
  "gi"
);

const EMAIL_RE = /(?<![A-Z0-9._%+-])[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>()]+/gi;
const PHONE_RE =
  /(?<!\d)(?:\+\d{1,3}[\s.-]?(?:\(?\d{1,4}\)?[\s.-]?){2,4}\d{2,5}|\(\d{3}\)[\s.-]?\d{3}[\s.-]?\d{4}|\d{3}[\s.-]\d{3}[\s.-]\d{4}|\d{5}[\s.-]\d{5,6}|\d{10})(?!\d)/g;
const ADDRESS_RE =
  /\b(?:(?:shipping|billing|office|postal|mailing|home|street)[ \t]+)?address[ \t]*[:=-][ \t]*([^\n;]{6,}?)(?=(?:[ \t]*,[ \t]*(?:(?:and|or)[ \t]+)?(?:see|visit|email|call|contact|phone|tel|https?:\/\/|www\.)|[ \t]*[;\n]|$))/gi;
const UNLABELED_ADDRESS_RE =
  /\b\d{1,5}[A-Za-z]?(?:[/-]\d{1,4}[A-Za-z]?)?[ \t]+(?:[A-Za-z0-9.'-]+[ \t]+){1,4}(?:Road|Rd\.?|Street|St\.?|Avenue|Ave\.?|Boulevard|Blvd\.?|Lane|Ln\.?|Drive|Dr\.?|Terrace|Court|Ct\.?|Way|Cross|Marg|Circle|Parkway|Pkwy\.?|Plaza|Nagar|Colony)(?:[ \t]*,[ \t]*(?!(?:(?:and|or)[ \t]+)?(?:see|visit|email|call|contact|phone|tel|https?:\/\/|www\.))[A-Za-z0-9][A-Za-z0-9 '-]{1,39}?){1,4}(?=(?:[ \t]*,?[ \t]+(?:and|or)[ \t]+(?:see|visit|email|call|contact|phone|tel|https?:\/\/|www\.)|[ \t]*,[ \t]*(?:see|visit|email|call|contact|phone|tel|https?:\/\/|www\.)|[ \t]*[;.\n]|$))/gi;

const HEX_COLOR_RE = /(?<![A-Za-z0-9_])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;
const FUNC_COLOR_RE = /\b(rgba?|hsla?|oklch|oklab)\(\s*([^()]{3,64})\)/gi;

const FONT_DECL_RE =
  /\b(?:font(?:-family)?|typeface)\s*[:=]\s*['"]?([A-Za-z][A-Za-z0-9\s-]{1,32}?)(?=['"\n,;/()]|$)/gi;
const FONT_SUFFIX_RE =
  /\b(?:(?:[A-Z][A-Za-z0-9-]*\s+){0,2}(?:Sans|Serif|Mono|Display|Grotesk|Neue|Inter|Roboto|Poppins|Montserrat|Satoshi|Manrope|Outfit|Geist|Courier))\b/g;
const AMBIGUOUS_SINGLE_FONTS = new Set(["display", "courier", "outfit", "mono", "sans", "serif"]);
const FONT_CONTEXT_RE =
  /(?:(?<!-)\bfont(?!-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black)\b)|\b(?:typeface|typography|heading|headings|body)\b|(?<!font-)\b(?:regular|medium|semibold|bold|italic)\b|\b\d{2}px\b|\b[1-9]00\b)/i;

const MILESTONE_LABEL_RE =
  /\b(phase\s*\d+|milestone\s*\d+|m\d+|sprint\s*\d+|deposit|advance|final\s+payment|design|frontend|backend|qa|launch|mvp)\b/gi;

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasWholeWord(text, term) {
  const trimmed = term.trim();
  if (!trimmed) return false;
  const escaped = escapeRegex(trimmed);
  const startBoundary = /^[a-zA-Z0-9_]/.test(trimmed) ? "\\b" : "";
  const endBoundary = /[a-zA-Z0-9_]$/.test(trimmed) ? "\\b" : "";
  return new RegExp(`${startBoundary}${escaped}${endBoundary}`, "i").test(text);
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

function isRealCalendarDate(year, month, day) {
  if (!Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  // When year is omitted, validate against a leap year (2028) so "Feb 29" is allowed while "Feb 31" is rejected
  const checkYear = year ?? 2028;
  const dt = new Date(Date.UTC(checkYear, month - 1, day));
  return (
    dt.getUTCFullYear() === checkYear &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function extractValidatedDates(text) {
  const results = [];
  for (const m of text.matchAll(CALENDAR_DATE_RE)) {
    if (m.index === undefined) continue;
    let year = null;
    let month = 0;
    let day = 0;

    if (m[1] && m[2]) {
      day = Number.parseInt(m[1], 10);
      month = MONTH_MAP[m[2].toLowerCase()] || 0;
      year = m[3] ? Number.parseInt(m[3], 10) : null;
    } else if (m[4] && m[5]) {
      month = MONTH_MAP[m[4].toLowerCase()] || 0;
      day = Number.parseInt(m[5], 10);
      year = m[6] ? Number.parseInt(m[6], 10) : null;
    } else if (m[7] && m[8] && m[9]) {
      year = Number.parseInt(m[7], 10);
      month = Number.parseInt(m[8], 10);
      day = Number.parseInt(m[9], 10);
    } else if (m[10] && m[11] && m[12]) {
      const first = Number.parseInt(m[10], 10);
      const second = Number.parseInt(m[11], 10);
      const rawYear = Number.parseInt(m[12], 10);
      year = rawYear < 100 ? 2000 + rawYear : rawYear;
      if (first > 12 && second <= 12) {
        day = first;
        month = second;
      } else if (second > 12 && first <= 12) {
        // US MM/DD/YYYY format (e.g. 12/20/2027)
        month = first;
        day = second;
      } else {
        day = first;
        month = second;
      }
    }

    if (!isRealCalendarDate(year, month, day)) continue;
    const canonical =
      year !== null
        ? `${year}-${pad2(month)}-${pad2(day)}`
        : `--${pad2(month)}-${pad2(day)}`;
    results.push({
      raw: m[0].trim(),
      index: m.index,
      end: m.index + m[0].length,
      canonical,
    });
  }
  return results;
}

function isValidCssColorFunction(fnName, rawArgs) {
  const fn = fnName.toLowerCase();
  const trimmed = rawArgs.trim();
  if (!trimmed) return false;
  const numTok = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;
  const pctTok = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)%$/;
  const degTok = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:deg|rad|grad|turn)?$/i;
  const alphaTok = /^(?:[+-]?(?:\d+(?:\.\d+)?|\.\d+)%?)$/;

  const isRgbChan = (t) => numTok.test(t) || pctTok.test(t);
  const isHslChan = (t, idx) => (idx === 0 ? degTok.test(t) : pctTok.test(t));
  const isOkChan = (t, idx) =>
    fn === "oklch" && idx === 2 ? degTok.test(t) : numTok.test(t) || pctTok.test(t);

  const checkChans = (chans) => {
    if (chans.length !== 3) return false;
    if (fn === "rgb" || fn === "rgba") return chans.every(isRgbChan);
    if (fn === "hsl" || fn === "hsla") return chans.every(isHslChan);
    return chans.every(isOkChan);
  };

  if (trimmed.includes(",")) {
    // Reject mixed slash/comma or empty segments like rgb(1,,,2)
    if (trimmed.includes("/") || fn === "oklch" || fn === "oklab") return false;
    const parts = trimmed.split(",").map((s) => s.trim());
    if (parts.some((p) => !p)) return false;
    if (parts.length === 3) return checkChans(parts);
    if (parts.length === 4) return checkChans(parts.slice(0, 3)) && alphaTok.test(parts[3]);
    return false;
  }

  const slashParts = trimmed.split("/");
  if (slashParts.length > 2) return false;
  const chans = slashParts[0].trim().split(/\s+/).filter(Boolean);
  if (!checkChans(chans)) return false;
  if (slashParts.length === 2) {
    const alpha = slashParts[1].trim();
    return Boolean(alpha) && alphaTok.test(alpha);
  }
  return true;
}

function normalizeWorkspaceUrl(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) {
    return { url: DEFAULT_WORKSPACE_URL, valid: true, warning: "" };
  }
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    const isLocalHost =
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "[::1]";
    if (
      parsed.protocol !== "https:" &&
      !(parsed.protocol === "http:" && isLocalHost)
    ) {
      return {
        url: DEFAULT_WORKSPACE_URL,
        valid: false,
        warning: "Workspace URL must use https:// (or http://localhost). Using default.",
      };
    }
    parsed.hash = "";
    if (parsed.pathname === "/" || parsed.pathname === "") {
      parsed.pathname = "/workspace";
    }
    return { url: parsed.toString().replace(/#.*$/, ""), valid: true, warning: "" };
  } catch {
    return {
      url: DEFAULT_WORKSPACE_URL,
      valid: false,
      warning: "Invalid Workspace URL. Using default.",
    };
  }
}

function trimUrlMatch(raw) {
  let result = raw;
  while (result.length > 0) {
    const last = result[result.length - 1];
    if (/[.,;:!?'"`]/.test(last)) {
      result = result.slice(0, -1);
      continue;
    }
    if (last === ")" && (result.match(/\(/g) || []).length < (result.match(/\)/g) || []).length) {
      result = result.slice(0, -1);
      continue;
    }
    break;
  }
  return result;
}

function detectPiiSpans(text) {
  const spans = [];
  if (text.includes("@")) {
    for (const m of text.matchAll(EMAIL_RE)) {
      if (m.index !== undefined) {
        spans.push({
          kind: "Email",
          value: m[0],
          tokenPrefix: "EMAIL",
          start: m.index,
          end: m.index + m[0].length,
        });
      }
    }
  }
  for (const m of text.matchAll(URL_RE)) {
    if (m.index !== undefined) {
      const cleaned = trimUrlMatch(m[0]);
      if (cleaned.length >= 4) {
        spans.push({
          kind: "Link",
          value: cleaned,
          tokenPrefix: "URL",
          start: m.index,
          end: m.index + cleaned.length,
        });
      }
    }
  }
  for (const m of text.matchAll(PHONE_RE)) {
    if (m.index !== undefined) {
      const raw = m[0];
      const digits = raw.replace(/\D/g, "");
      const hasPlus = raw.startsWith("+");
      const before = text.slice(Math.max(0, m.index - 12), m.index);
      const after = text.slice(
        m.index + raw.length,
        Math.min(text.length, m.index + raw.length + 20)
      );
      const isCurrency =
        /[₹$€£¥]\s*$/.test(before) ||
        /\b(?:rs\.?|inr|usd|eur|gbp)\s*$/i.test(before) ||
        /^\s*(?:rupees?|inr|usd|eur|gbp|dollars?|euros?|pounds?|\/(?:mo|month|yr|year|hr|hour|night))\b/i.test(
          after
        ) ||
        (!hasPlus && /^\d+000\s*-\s*\d+000$/.test(raw));
      if (
        !isCurrency &&
        digits.length <= 15 &&
        (hasPlus ? digits.length >= 8 : digits.length >= 10)
      ) {
        spans.push({
          kind: "Phone",
          value: raw,
          tokenPrefix: "PHONE",
          start: m.index,
          end: m.index + raw.length,
        });
      }
    }
  }
  const labeledAddressSpans = [];
  for (const m of text.matchAll(ADDRESS_RE)) {
    const val = m[1] ? m[1].trim().replace(/[,;]+$/, "").trim() : "";
    if (
      m.index !== undefined &&
      val.length >= 6 &&
      !/^\[(?:ADDRESS|EMAIL|PHONE|URL)_\d+\]$/i.test(val)
    ) {
      const valOffset = m[0].lastIndexOf(val);
      if (valOffset >= 0) {
        const start = m.index + valOffset;
        const end = start + val.length;
        labeledAddressSpans.push({ start, end });
        spans.push({
          kind: "Address",
          value: val,
          tokenPrefix: "ADDRESS",
          start,
          end,
        });
      }
    }
  }
  for (const m of text.matchAll(UNLABELED_ADDRESS_RE)) {
    if (m.index === undefined) continue;
    const val = m[0].trim().replace(/[.,;:\s]+$/, "").trim();
    if (!val || val.length < 10) continue;
    const start = m.index;
    const end = start + val.length;
    const insideLabeled = labeledAddressSpans.some(
      (s) => start >= s.start && end <= s.end
    );
    if (insideLabeled) continue;
    spans.push({
      kind: "Address",
      value: val,
      tokenPrefix: "ADDRESS",
      start,
      end,
    });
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

  // Filter allowlist BEFORE non-overlapping deduplication so nested PII stays protected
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
  const colors = new Set();
  for (const m of text.matchAll(HEX_COLOR_RE)) {
    if (m.index === undefined) continue;
    const raw = m[0];
    // Exclude numeric ticket/issue/order IDs of 3-8 digits in ticket context (e.g. Ticket #404, Ticket #123456)
    if (/^#\d{3,8}$/.test(raw)) {
      const before = text.slice(Math.max(0, m.index - 24), m.index);
      if (
        /\b(?:ticket|issue|pr|bug|order|invoice|item|room|step|ref|no|number|case|id)\s*$/i.test(
          before
        )
      ) {
        continue;
      }
    }
    colors.add(raw.toUpperCase());
  }
  for (const m of text.matchAll(FUNC_COLOR_RE)) {
    if (isValidCssColorFunction(m[1], m[2])) {
      colors.add(m[0].trim());
    }
  }

  const fonts = new Set();
  for (const m of text.matchAll(FONT_DECL_RE)) {
    const val = m[1] ? m[1].trim().replace(/^["'`]+|["'`.,;:]+$/g, "").trim() : "";
    if (val.length >= 2) fonts.add(val.replace(/\s+/g, " "));
  }
  for (const m of text.matchAll(FONT_SUFFIX_RE)) {
    if (m.index === undefined || !m[0] || m[0].length < 3) continue;
    const candidate = m[0].trim().replace(/\s+/g, " ");
    if (!candidate.includes(" ") && AMBIGUOUS_SINGLE_FONTS.has(candidate.toLowerCase())) {
      const beforeClause =
        text.slice(Math.max(0, m.index - 40), m.index).split(/[.!?\n]/).pop() || "";
      const afterClause =
        text
          .slice(
            m.index + m[0].length,
            Math.min(text.length, m.index + m[0].length + 40)
          )
          .split(/[.!?\n]/)[0] || "";
      if (!FONT_CONTEXT_RE.test(`${beforeClause} ${afterClause}`)) continue;
    }
    fonts.add(candidate);
  }
  return { colors: Array.from(colors), fonts: Array.from(fonts).slice(0, 8) };
}

function detectCurrencyCode(raw) {
  if (/₹|\b(?:rs\.?|inr|rupees?)\b|\/-/i.test(raw)) return "INR";
  if (/\$|\b(?:usd|dollars?)\b/i.test(raw)) return "USD";
  if (/€|\b(?:eur|euros?)\b/i.test(raw)) return "EUR";
  if (/£|\b(?:gbp|pounds?)\b/i.test(raw)) return "GBP";
  return "UNKNOWN";
}

function parseMonetaryValue(raw) {
  const numMatch = raw.match(/\d[\d,]*(?:\.\d+)?/);
  if (!numMatch) return 0;
  let val = Number.parseFloat(numMatch[0].replace(/,/g, ""));
  if (!Number.isFinite(val)) return 0;
  const lower = raw.toLowerCase();
  if (/\b(?:cr|crores?)\b/.test(lower)) val *= 10_000_000;
  else if (/\b(?:lakhs?|lacs?)\b/.test(lower)) val *= 100_000;
  else if (/\bmillion\b|\d\s*m\b/.test(lower)) val *= 1_000_000;
  else if (/\bthousand\b|\d\s*k\b/.test(lower)) val *= 1_000;
  return Math.round(val * 100) / 100;
}

function isRateExpression(raw) {
  return /(?:\s*\/\s*(?:hr|hour|day|mo|month|wk|week)|per\s+(?:hour|day|month|week))\b/i.test(raw);
}

function isLikelyYearOrPhone(cleaned, hasCurrencyOrUnit) {
  if (hasCurrencyOrUnit) return false;
  const digitsOnly = cleaned.replace(/\D/g, "");
  // Reject 10+ digit phone-like bare numbers
  if (digitsOnly.length >= 10 && !cleaned.includes(",")) return true;
  // Reject bare 4-digit calendar years (1990-2099)
  if (/^(?:199\d|20\d{2})$/.test(cleaned)) return true;
  return false;
}

function extractBudgetCandidates(text) {
  const candidates = [];
  const seenSpan = new Set();
  const push = (raw, index, isRange, fromContext) => {
    const cleaned = raw.trim().replace(/[,.;:!?]+$/, "").trim();
    if (!cleaned) return;
    const hasCurrencyOrUnit = new RegExp(
      `${BUDGET_CUR_PREFIX}|${BUDGET_CUR_SUFFIX}|\\d\\s?${BUDGET_UNIT}`,
      "i"
    ).test(cleaned);
    if (isLikelyYearOrPhone(cleaned, hasCurrencyOrUnit)) return;
    const spanKey = `${index}:${index + cleaned.length}`;
    if (seenSpan.has(spanKey)) return;
    seenSpan.add(spanKey);
    const currency = detectCurrencyCode(cleaned);
    const numVal = parseMonetaryValue(cleaned);
    const isRate = isRateExpression(cleaned);
    const kind = isRate ? "rate" : "project_budget";
    candidates.push({
      raw: cleaned,
      index,
      end: index + cleaned.length,
      isRange,
      fromContext,
      currency,
      numVal,
      isRate,
      kind,
      canonicalKey: `${currency}:${numVal}:${kind}`,
    });
  };

  for (const m of text.matchAll(BUDGET_RANGE_RE)) {
    if (m.index === undefined) continue;
    const raw = m[0].trim();
    if (
      !new RegExp(`${BUDGET_CUR_PREFIX}|${BUDGET_CUR_SUFFIX}|\\d\\s?${BUDGET_UNIT}`, "i").test(
        raw
      )
    ) {
      continue;
    }
    push(raw, m.index, true, false);
  }
  for (const m of text.matchAll(BUDGET_SINGLE_RE)) {
    if (m.index === undefined) continue;
    push(m[0], m.index, false, false);
  }
  for (const m of text.matchAll(BUDGET_CONTEXT_BARE_RE)) {
    if (m.index === undefined || !m[1]) continue;
    const valOffset = m[0].lastIndexOf(m[1]);
    if (valOffset >= 0) {
      push(m[1], m.index + valOffset, false, true);
    }
  }
  for (const m of text.matchAll(BUDGET_SHORTHAND_RE)) {
    if (m.index === undefined) continue;
    const before = (text.slice(Math.max(0, m.index - 40), m.index).split(/[.!?\n]/).pop() || "");
    if (/\b(?:budget|price|cost|spend|cap|quote|estimate|fee|fees|retainer|pricing|under|around|about|pay|paid)\b/i.test(before)) {
      push(m[0], m.index, false, true);
    }
  }

  return candidates;
}

function extractBestBudget(text) {
  const candidates = extractBudgetCandidates(text);
  if (candidates.length === 0) return null;

  const scored = candidates.map((c) => {
    const before =
      text.slice(Math.max(0, c.index - 40), c.index).split(/[.!?\n]/).pop() || "";
    const after =
      text
        .slice(c.end, Math.min(text.length, c.end + 24))
        .split(/[.!?\n]/)[0] || "";
    let score = c.isRange ? 3 : c.fromContext ? 1 : 2;
    if (
      c.fromContext ||
      /\b(?:budget|cost|spend|cap|quote|estimate|total\s+fee|rate|fee|fees|retainer|pricing)\b/i.test(
        before
      )
    ) {
      score += 10;
    }
    if (
      /\b(?:nightly\s+rate|daily\s+rate|example|sample|listing|placeholder|unit\s+price)\b/i.test(
        before
      )
    ) {
      score -= 12;
    }
    if (/^\s*\/\s*(?:night|day|item|unit|ticket|seat)\b/i.test(after)) {
      score -= 12;
    }
    const isApprox =
      c.isRange ||
      c.isRate ||
      score <= 0 ||
      c.numVal <= 0 ||
      /-\s*$/.test(before) ||
      /\b(?:around|roughly|approx(?:imately)?|maybe|about|up\s+to|under|max|maximum|at\s+most|at\s+least|minimum)\s*$/i.test(
        before
      );
    return { ...c, score, isApprox };
  });

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index));
  return scored[0];
}

function detectContradictions(text, budgetInfo) {
  const contradictions = [];
  const hasShortHorizon =
    /\b(?:(?:next|in|within|in\s+under)\s+[1-7]\s+days?|24\s*hours?|48\s*hours?|by\s+(?:friday|tomorrow|monday)|this\s+weekend)\b/i.test(
      text
    );
  const hasMultiPlatformOrComplex =
    /\b(?:ios\s+and\s+android|android\s+and\s+ios|multi-vendor|marketplace|custom\s+erp|role-based\s+admin)\b/i.test(
      text
    );
  if (hasShortHorizon && hasMultiPlatformOrComplex) {
    contradictions.push({
      title: "Compressed Timeline vs. Multi-Module Build",
      detail:
        "Short delivery window conflicts with multi-platform or multi-module engineering scope.",
    });
  }

  const hasMinimalClaim =
    /\b(?:1-page|one-page|minimal\s+site|super\s+basic|simple\s+landing)\b/i.test(
      text
    );
  if (hasMinimalClaim && hasMultiPlatformOrComplex) {
    contradictions.push({
      title: "Minimal Scope Claim vs. Complex Requirements",
      detail:
        "Client describes a minimal/basic build while requesting complex multi-module features.",
    });
  }

  // Currency-aware tight-budget contradiction check; never fire on hourly/daily/monthly rates or unknown currencies
  if (
    budgetInfo &&
    budgetInfo.kind === "project_budget" &&
    budgetInfo.currency !== "UNKNOWN" &&
    hasMultiPlatformOrComplex &&
    /\b(?:tight|under)\b/i.test(text) &&
    budgetInfo.numVal > 0
  ) {
    const lowCapThreshold = budgetInfo.currency === "INR" ? 20_000 : 1_000;
    if (budgetInfo.numVal <= lowCapThreshold) {
      contradictions.push({
        title: "Tight Budget vs. Enterprise Scope",
        detail:
          "Low budget cap conflicts with multi-module engineering requirements.",
      });
    }
  }

  return contradictions;
}

function runAudit(text) {
  const risks = VAGUE_RULES.filter((r) => hasWholeWord(text, r.term));
  const design = extractDesign(text);
  const budgetInfo = extractBestBudget(text);
  const contradictions = detectContradictions(text, budgetInfo);
  const validDates = extractValidatedDates(text);

  const hasDeliverable =
    /\b(?:\d+-page\s+)?(?:website|web app|mobile app|landing page|dashboard|store|marketplace|redesign|portal)\b/i.test(
      text
    );
  const hasExactCount =
    /\b(?:[1-9]\d*-page|[1-9]\d*\s+(?:pages?|screens?|views?))\b/i.test(text) &&
    !/\b(?:around|roughly|about|at least|up to|minimum|maximum|\+)\b/i.test(text);
  const hasElastic =
    /\b(?:etc|and more|full flexibility|full creative flexibility|simple)\b/i.test(text);
  const deliverableOk = hasDeliverable && hasExactCount && !hasElastic;

  const hasFeatures =
    /\b(?:ordering|checkout|booking|payment|login|auth|dashboard|notifications|razorpay|stripe|real-time|erp|crm|analytics)\b/i.test(
      text
    );
  const featuresOk = hasFeatures && !hasElastic;

  const hasYouHandle =
    /\b(?:you handle|you write|you create|figure out the copy|handle the text)\b/i.test(
      text
    );
  const hasAssets =
    /\b(?:figma|assets|logos|brand|client provides|we have)\b/i.test(text);
  const assetsState = hasYouHandle ? "warn" : hasAssets ? "ok" : "miss";

  const hasDate = validDates.length > 0;
  const hasVagueDate =
    /\b(?:asap|next week|next month|tomorrow|by friday|next \d+ days|within \d+ (?:days?|weeks?))\b/i.test(
      text
    );
  const deadlineState =
    hasDate && !hasVagueDate ? "ok" : hasDate || hasVagueDate ? "warn" : "miss";

  const budgetState = budgetInfo ? (budgetInfo.isApprox ? "warn" : "ok") : "miss";
  const hasDod =
    /\b(?:\d+\s+revisions?|sign-?off|qa|acceptance|warranty|milestone approval)\b/i.test(
      text
    );

  const pillars = [
    {
      name: "Deliverables",
      weight: 20,
      state: deliverableOk ? "ok" : hasDeliverable ? "warn" : "miss",
      label: deliverableOk ? "Verified" : hasDeliverable ? "Unclear" : "Missing",
    },
    {
      name: "Features",
      weight: 20,
      state: featuresOk ? "ok" : hasFeatures ? "warn" : "miss",
      label: featuresOk ? "Verified" : hasFeatures ? "Unclear" : "Missing",
    },
    {
      name: "Assets",
      weight: 15,
      state: assetsState,
      label:
        assetsState === "ok"
          ? "Verified"
          : assetsState === "warn"
            ? "Unclear"
            : "Missing",
    },
    {
      name: "Deadline",
      weight: 15,
      state: deadlineState,
      label:
        deadlineState === "ok"
          ? "Verified"
          : deadlineState === "warn"
            ? "Unclear"
            : "Missing",
    },
    {
      name: "Budget",
      weight: 15,
      state: budgetState,
      label:
        budgetState === "ok"
          ? "Verified"
          : budgetState === "warn"
            ? "Unclear"
            : "Missing",
    },
    {
      name: "Done Def.",
      weight: 15,
      state: hasDod ? "ok" : "miss",
      label: hasDod ? "Verified" : "Missing",
    },
  ];

  let score = 0;
  for (const p of pillars) {
    if (p.state === "ok") score += p.weight;
    else if (p.state === "warn") score += Math.round(p.weight * 0.45);
  }
  score = Math.min(100, Math.max(0, score));

  const missingCount = pillars.filter((p) => p.state === "miss").length;
  const verdict =
    contradictions.length > 0 || score < 50
      ? "Do Not Quote Yet"
      : score >= 80 && missingCount === 0
        ? "Safe to Quote"
        : "Conditional Estimate";

  const contradictionNote =
    contradictions.length > 0
      ? ` ${contradictions.length} scope ${contradictions.length === 1 ? "contradiction" : "contradictions"} detected.`
      : "";
  const summary = `${risks.length} risk ${risks.length === 1 ? "phrase" : "phrases"} flagged across 6 pillars.${contradictionNote}${design.colors.length || design.fonts.length ? ` Found ${design.colors.length} color and ${design.fonts.length} font tokens.` : ""}`;

  // Build concise plain-English point-wise summary + what client actually meant
  const plainRequirements = [
    {
      label: "Build",
      text: deliverableOk
        ? "Deliverable and page count stated clearly."
        : hasDeliverable
          ? "Deliverable named, but exact page/screen count is unconfirmed."
          : "Missing clear deliverable type.",
    },
    {
      label: "Features",
      text: featuresOk
        ? "Core features listed cleanly."
        : hasFeatures
          ? "Features named, but scope has open-ended wording."
          : "No concrete features listed yet.",
    },
    {
      label: "Timeline",
      text:
        deadlineState === "ok"
          ? `Target date: ${validDates[0].raw}.`
          : deadlineState === "warn"
            ? "Urgent or relative deadline without locked calendar milestone."
            : "No target deadline given.",
    },
    {
      label: "Budget",
      text: budgetInfo
        ? budgetInfo.kind === "rate"
          ? `Rate mentioned (${budgetInfo.raw}), not a fixed project cap.`
          : budgetInfo.isApprox
            ? `Ballpark budget (${budgetInfo.raw}), not a locked fixed quote.`
            : `Budget stated: ${budgetInfo.raw}.`
        : "No budget figure stated.",
    },
  ];

  const plainIntent = [];
  const seenIntent = new Set();
  const pushIntent = (phrase, meaning) => {
    if (seenIntent.has(meaning) || plainIntent.length >= 4) return;
    seenIntent.add(meaning);
    plainIntent.push({ phrase, meaning });
  };
  for (const r of risks) {
    const t = r.term.toLowerCase();
    if (t.includes("dynamic")) pushIntent(r.term, "Needs a CMS/backend so client can edit content.");
    else if (t.includes("real-time") || t.includes("booking")) pushIntent(r.term, "Needs live server alerts/scheduling, not a static page.");
    else if (t.includes("dashboard")) pushIntent(r.term, "Needs auth roles, metrics schema, and staff views.");
    else if (t.includes("razorpay") || t.includes("stripe") || t.includes("online ordering")) pushIntent(r.term, "Needs cart/payment keys and refund edge-case handling.");
    else if (t.includes("you handle")) pushIntent(r.term, "Client expects you to supply copy and photos.");
    else if (t.includes("flexibility") || t === "etc") pushIntent(r.term, "Open-ended scope; lock page count and revisions first.");
    else if (["modern", "clean", "sleek", "attractive"].includes(t)) pushIntent(r.term, "Subjective visual taste; ask for 2 to 3 example sites.");
  }
  if (contradictions.length > 0) {
    pushIntent("Scope conflict", "Timeline, budget, or complexity asks contradict each other.");
  }
  if (plainIntent.length === 0) {
    pushIntent("Direct brief", "Core asks are straightforward; confirm any missing pillars before quoting.");
  }

  return {
    score,
    verdict,
    summary,
    pillars,
    risks,
    design,
    contradictions,
    plainRequirements,
    plainIntent,
  };
}

function extractClauseLabel(text, index) {
  const before =
    text.slice(Math.max(0, index - 64), index).split(/[.!?\n;]/).pop() || "";
  const matches = Array.from(before.matchAll(MILESTONE_LABEL_RE));
  if (matches.length === 0) return null;
  return matches[matches.length - 1][1].toLowerCase().replace(/\s+/g, " ");
}

function isDeadlineContextForDate(text, start, end) {
  const before =
    text.slice(Math.max(0, start - 60), start).split(/[.!?\n]/).pop() || "";
  const after =
    text.slice(end, Math.min(text.length, end + 40)).split(/[.!?\n]/)[0] || "";
  const clause = `${before} ${after}`;
  const hasDelivery =
    /\b(?:launch|deliver|delivery|deadline|live|go\s+live|due|ship|release|finish|complete|target|milestone|phase|by|before|until|moved?|push(?:ed)?|schedule|timeline|kickoff)\b/i.test(
      clause
    );
  const hasMeeting =
    /\b(?:meet|meeting|call|sync|catchup|catch-up|zoom|demo|interview|chat|discuss|standup|check-in)\b/i.test(
      clause
    );
  if (hasMeeting && !/\b(?:launch|deliver|deadline|due|ship|release|milestone|phase)\b/i.test(clause)) {
    return false;
  }
  return hasDelivery;
}

function runDrift(baseline, followUp) {
  if (!baseline.trim() || !followUp.trim()) {
    return { items: [], verdict: "No Drift Detected", buffer: 0 };
  }
  const items = [];
  const seenTerms = new Set();
  const add = (term, reason, high) => {
    const key = term.trim().toLowerCase();
    if (!key || seenTerms.has(key)) return;
    seenTerms.add(key);
    items.push({ term: term.trim(), reason, high });
  };

  for (const r of VAGUE_RULES) {
    if (hasWholeWord(followUp, r.term) && !hasWholeWord(baseline, r.term)) {
      add(r.term, r.reason, r.high);
    }
  }

  // Hidden-complexity feature additions (parity with web app)
  for (const feat of FEATURE_DRIFT_TERMS) {
    if (hasWholeWord(followUp, feat) && !hasWholeWord(baseline, feat)) {
      add(
        feat,
        "New functional capability requested outside the pinned baseline.",
        true
      );
    }
  }

  // New third-party integrations
  const baseIntegrations = new Set(
    Array.from(baseline.matchAll(INTEGRATION_RE)).map((m) => m[0].toLowerCase())
  );
  for (const m of followUp.matchAll(INTEGRATION_RE)) {
    if (!baseIntegrations.has(m[0].toLowerCase())) {
      add(m[0], "New third-party integration outside the agreed baseline.", true);
    }
  }

  // Budget changes (canonical monetary values + milestone-labeled comparison)
  const baseBudgetList = extractBudgetCandidates(baseline);
  const baseBudgetKeys = new Set(baseBudgetList.map((b) => b.canonicalKey));
  const baseBudgetAmounts = new Set(baseBudgetList.map((b) => `${b.numVal}:${b.isRate}`));
  const baseBudgetByLabel = new Map();
  for (const b of baseBudgetList) {
    const lbl = extractClauseLabel(baseline, b.index);
    if (lbl) baseBudgetByLabel.set(lbl, b.canonicalKey);
  }

  for (const b of extractBudgetCandidates(followUp)) {
    const lbl = extractClauseLabel(followUp, b.index);
    if (lbl && baseBudgetByLabel.has(lbl)) {
      if (baseBudgetByLabel.get(lbl) !== b.canonicalKey) {
        add(
          `${lbl}: ${b.raw}`,
          "Budget assigned to this milestone differs from the pinned baseline.",
          true
        );
      }
      continue;
    }
    const matchesExact = baseBudgetKeys.has(b.canonicalKey);
    const matchesUnknownCurrency =
      b.currency === "UNKNOWN" && baseBudgetAmounts.has(`${b.numVal}:${b.isRate}`);
    if (!matchesExact && !matchesUnknownCurrency) {
      add(
        b.raw,
        "New or altered budget figure differs from the pinned baseline.",
        true
      );
    }
  }

  // Calendar date shifts (validated dates, canonical comparison, delivery context, milestone-aware)
  const baseDates = extractValidatedDates(baseline);
  const baseDateCanon = new Set(baseDates.map((d) => d.canonical));
  const baseDateByLabel = new Map();
  for (const d of baseDates) {
    const lbl = extractClauseLabel(baseline, d.index);
    if (lbl) baseDateByLabel.set(lbl, d.canonical);
  }

  for (const d of extractValidatedDates(followUp)) {
    if (!isDeadlineContextForDate(followUp, d.index, d.end)) continue;
    const lbl = extractClauseLabel(followUp, d.index);
    if (lbl && baseDateByLabel.has(lbl)) {
      if (baseDateByLabel.get(lbl) !== d.canonical) {
        add(
          `${lbl}: ${d.raw}`,
          "Target date for this milestone differs from the pinned baseline.",
          true
        );
      }
      continue;
    }
    if (!baseDateCanon.has(d.canonical)) {
      add(d.raw, "New target calendar date differs from the pinned baseline.", true);
    }
  }

  // Scope minimizers ("just add", "one small thing")
  for (const m of followUp.matchAll(MINIMIZER_RE)) {
    if (!hasWholeWord(baseline, m[0])) {
      add(
        m[0].trim(),
        "Scope-minimizing phrasing often introduces unquoted extra work.",
        false
      );
    }
  }

  // New design tokens
  const baseDesign = extractDesign(baseline);
  const nextDesign = extractDesign(followUp);
  for (const c of nextDesign.colors) {
    if (!baseDesign.colors.includes(c)) {
      add(c, "New color token added after baseline.", false);
    }
  }
  for (const f of nextDesign.fonts) {
    if (!baseDesign.fonts.includes(f)) {
      add(f, "New font requested after baseline.", false);
    }
  }

  const highCount = items.filter((i) => i.high).length;
  const buffer = Math.min(60, highCount * 15 + (items.length - highCount) * 6);
  const verdict =
    highCount > 0
      ? "Change Order Required"
      : items.length > 0
        ? "Minor Clarification"
        : "No Drift Detected";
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
const statusBannerEl = el("status-banner");
const piiToggleEl = el("pii-toggle");
const piiBarEl = el("pii-bar");
const piiSummaryEl = el("pii-summary");
const piiReviewBtn = el("pii-review-btn");
const piiListEl = el("pii-list");
const piiHandoffWarningEl = el("pii-handoff-warning");
const openFullBtn = el("open-full-btn");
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
const urlStatusEl = el("url-status");
const themeBtn = el("theme-btn");
const saveBaselineBtn = el("save-baseline-btn");
const clearBaselineBtn = el("clear-baseline-btn");
const copyChangeOrderBtn = el("copy-change-order-btn");

let activeMode = "audit";
let baselineText = "";
let piiReviewOpen = false;
const allowedPii = new Set();
let latestAudit = null;
let latestDrift = null;
let statusTimer = null;
let baselineTimer = null;
let currentWindowId = null;
let windowIdResolved = false;
let deferredPendingSelection = null;
let lastConsumedNonce = "";
let latestRequestedNonce = "";
let unmaskedHandoffConfirmed = false;

function resetUnmaskedHandoffConfirmation() {
  unmaskedHandoffConfirmed = false;
  if (openFullBtn) {
    openFullBtn.textContent = "Open Full Audit";
  }
}

function showStatus(msg) {
  if (!statusBannerEl) return;
  statusBannerEl.textContent = msg;
  statusBannerEl.classList.remove("hidden");
  if (statusTimer) clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    statusBannerEl.classList.add("hidden");
    statusTimer = null;
  }, 3200);
}

function updateBaselineUi(justPinned) {
  if (!saveBaselineBtn || !clearBaselineBtn) return;
  if (baselineText) {
    saveBaselineBtn.textContent = justPinned ? "Baseline Pinned" : "Update Drift Baseline";
    clearBaselineBtn.classList.remove("hidden");
  } else {
    saveBaselineBtn.textContent = "Pin as Drift Baseline";
    clearBaselineBtn.classList.add("hidden");
  }
  if (copyChangeOrderBtn) {
    copyChangeOrderBtn.disabled = !baselineText || !inputEl.value.trim();
  }
}

function applyTheme(mode, persist = true) {
  document.documentElement.setAttribute("data-theme", mode);
  if (persist) {
    chrome.storage.local.set({ [THEME_KEY]: mode });
  }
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

const copyTimers = new WeakMap();

function updateDockAction() {
  const hasText = inputEl.value.trim().length > 0;
  dockActionBtn.disabled =
    !hasText ||
    (activeMode === "drift" &&
      !baselineText &&
      scrollContainer.scrollTop > sectionSource.offsetHeight * 0.55);
  if (copyTimers.has(dockActionBtn)) return;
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
  if (typeof sectionAudit.scrollIntoView === "function") {
    sectionAudit.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  setTimeout(updateDockAction, 350);
}

function renderPiiBar() {
  const text = safeSlice(inputEl.value, 8000);
  const allDetected = detectPiiItems(text);
  const res = maskTextWithAllowlist(text, piiToggleEl.checked, allowedPii);

  if (piiHandoffWarningEl) {
    if (!piiToggleEl.checked && allDetected.length > 0) {
      piiHandoffWarningEl.textContent = unmaskedHandoffConfirmed
        ? `PII masking is off: ${allDetected.length} sensitive ${allDetected.length === 1 ? "item" : "items"} will be sent unmasked. Click again to open anyway, or re-enable PII above.`
        : `PII masking is off: ${allDetected.length} sensitive ${allDetected.length === 1 ? "item" : "items"} detected. Re-enable PII above before opening full audit.`;
      piiHandoffWarningEl.classList.remove("hidden");
    } else {
      piiHandoffWarningEl.textContent = "";
      piiHandoffWarningEl.classList.add("hidden");
    }
  }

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
  piiListEl.textContent = "";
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
  const text = safeSlice(inputEl.value, 8000);
  countEl.textContent = `${text.length}/8000`;
  renderPiiBar();
  updateBaselineUi(false);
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
  pillarsEl.textContent = "";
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

  const contradictionsBox = el("contradictions-box");
  const contradictionsList = el("contradictions-list");
  if (contradictionsBox && contradictionsList) {
    contradictionsList.textContent = "";
    if (latestAudit.contradictions.length > 0) {
      contradictionsBox.classList.remove("hidden");
      for (const c of latestAudit.contradictions) {
        const li = document.createElement("li");
        li.className = "risk-item high";
        li.textContent = `${c.title}: ${c.detail}`;
        contradictionsList.appendChild(li);
      }
    } else {
      contradictionsBox.classList.add("hidden");
    }
  }

  const plainBox = el("plain-summary-box");
  const plainReqList = el("plain-req-list");
  const plainIntentList = el("plain-intent-list");
  if (plainBox && plainReqList && plainIntentList) {
    plainReqList.textContent = "";
    plainIntentList.textContent = "";
    plainBox.classList.remove("hidden");
    for (const req of latestAudit.plainRequirements) {
      const li = document.createElement("li");
      li.className = "plain-item";
      const lbl = document.createElement("span");
      lbl.className = "plain-item-label";
      lbl.textContent = `${req.label}: `;
      li.appendChild(lbl);
      li.appendChild(document.createTextNode(req.text));
      plainReqList.appendChild(li);
    }
    for (const item of latestAudit.plainIntent) {
      const li = document.createElement("li");
      li.className = "plain-item";
      const lbl = document.createElement("span");
      lbl.className = "plain-item-label";
      lbl.textContent = `"${item.phrase}" -> `;
      li.appendChild(lbl);
      li.appendChild(document.createTextNode(item.meaning));
      plainIntentList.appendChild(li);
    }
  }

  const tokensCard = el("tokens-card");
  const colorsRow = el("colors-row");
  const fontsRow = el("fonts-row");
  colorsRow.textContent = "";
  fontsRow.textContent = "";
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
  riskList.textContent = "";
  if (latestAudit.risks.length === 0) {
    const li = document.createElement("li");
    li.className = "risk-item safe";
    li.textContent = "No common ambiguity triggers detected.";
    riskList.appendChild(li);
  } else {
    for (const r of latestAudit.risks.slice(0, 8)) {
      const li = document.createElement("li");
      li.className = `risk-item${r.high ? " high" : ""}`;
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
  driftList.textContent = "";
  if (!baselineText) {
    el("drift-note").textContent =
      "Click Pin as Drift Baseline in the message card above, then paste a follow-up message to compare.";
  } else if (latestDrift.items.length === 0) {
    el("drift-note").textContent =
      "No new out-of-scope additions detected against your pinned baseline.";
  } else {
    el("drift-note").textContent =
      `Found ${latestDrift.items.length} addition(s) outside your pinned baseline.`;
    for (const item of latestDrift.items.slice(0, 8)) {
      const li = document.createElement("li");
      li.className = `risk-item${item.high ? " high" : ""}`;
      li.textContent = `"${item.term}": ${item.reason}`;
      driftList.appendChild(li);
    }
  }
}

async function writeClipboardSafe(body) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(body);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const helper = document.createElement("textarea");
    helper.value = body;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    document.body.appendChild(helper);
    helper.select();
    const ok = typeof document.execCommand === "function" && document.execCommand("copy");
    document.body.removeChild(helper);
    return Boolean(ok);
  } catch {
    return false;
  }
}

async function copyTextWithFeedback(triggerBtn, body) {
  const copied = await writeClipboardSafe(body);
  if (!copied) {
    showStatus("Could not access clipboard. Copy the text manually.");
    return;
  }
  const isDock = triggerBtn === dockActionBtn;
  if (!isDock && !triggerBtn.dataset.origLabel) {
    triggerBtn.dataset.origLabel = triggerBtn.textContent || "Copy";
  }
  triggerBtn.textContent = "Copied!";
  const existingTimer = copyTimers.get(triggerBtn);
  if (existingTimer) clearTimeout(existingTimer);
  const timer = setTimeout(() => {
    copyTimers.delete(triggerBtn);
    if (isDock) {
      updateDockAction();
    } else {
      triggerBtn.textContent = triggerBtn.dataset.origLabel || "Copy";
    }
  }, 1400);
  copyTimers.set(triggerBtn, timer);
}

async function copyWaQuestions(triggerBtn) {
  if (!latestAudit) return;
  const qs = latestAudit.risks
    .slice(0, 5)
    .map((r, i) => `${i + 1}. Can you clarify "${r.term}"? (${r.reason})`);
  const body =
    qs.length > 0
      ? `Hi! Thanks for sharing your requirements. Before I finalize the quote, could you confirm:\n\n${qs.join("\n")}\n\nOnce confirmed, I will share the final estimate.`
      : "Hi! Thanks for sharing your requirements. Could you confirm your exact deadline, budget cap, and revision policy?";
  await copyTextWithFeedback(triggerBtn, body);
}

async function copyChangeOrder(triggerBtn) {
  if (!latestDrift || !baselineText) return;
  const lines = latestDrift.items
    .slice(0, 6)
    .map((i, idx) => `${idx + 1}. "${i.term}": ${i.reason}`);
  const body =
    lines.length > 0
      ? `Hi! Thanks for the update. To keep our schedule and quote on track, I flagged a few additions outside our baseline:\n\n${lines.join("\n")}\n\nHappy to include these as a Change Order (+${latestDrift.buffer}% buffer). Would you like a revised quote?`
      : "Hi! Reviewed your update and everything aligns with our agreed baseline.";
  await copyTextWithFeedback(triggerBtn, body);
}

scrollContainer.addEventListener("scroll", updateDockAction, { passive: true });
inputEl.addEventListener("input", () => {
  resetUnmaskedHandoffConfirmation();
  renderAll();
});
piiToggleEl.addEventListener("change", () => {
  resetUnmaskedHandoffConfirmation();
  renderAll();
});
piiReviewBtn.addEventListener("click", () => {
  piiReviewOpen = !piiReviewOpen;
  renderPiiBar();
});

jumpSourceBtn.addEventListener("click", () => {
  if (typeof sectionSource.scrollIntoView === "function") {
    sectionSource.scrollIntoView({ behavior: "smooth", block: "start" });
  }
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

copyChangeOrderBtn.addEventListener("click", (e) => {
  void copyChangeOrder(e.currentTarget);
});

settingsBtn.addEventListener("click", () => {
  settingsDrawer.classList.toggle("hidden");
});

themeBtn.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme") || "light";
  applyTheme(current === "dark" ? "light" : "dark", true);
});

appUrlEl.addEventListener("change", () => {
  const normalized = normalizeWorkspaceUrl(appUrlEl.value);
  appUrlEl.value = normalized.url;
  chrome.storage.local.set({ [URL_KEY]: normalized.url });
  if (urlStatusEl) {
    if (!normalized.valid) {
      urlStatusEl.textContent = normalized.warning;
      urlStatusEl.classList.remove("hidden");
    } else {
      urlStatusEl.textContent = "";
      urlStatusEl.classList.add("hidden");
    }
  }
});

el("paste-btn").addEventListener("click", async () => {
  try {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== "function") {
      throw new Error("Clipboard API unavailable");
    }
    const t = await navigator.clipboard.readText();
    if (t && t.trim()) {
      allowedPii.clear();
      resetUnmaskedHandoffConfirmation();
      inputEl.value = safeSlice(t, 8000);
      scrollToAudit();
    } else {
      showStatus("Clipboard is empty. Copy a client message first or type below.");
      inputEl.focus();
    }
  } catch {
    showStatus("Clipboard access blocked. Press Ctrl+V / Cmd+V inside the text box.");
    inputEl.focus();
  }
});

el("grab-selection-btn").addEventListener("click", async () => {
  let grabbed = "";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id && chrome.scripting && typeof chrome.scripting.executeScript === "function") {
      let results = null;
      try {
        results = await chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: true },
          func: () => (window.getSelection ? String(window.getSelection()) : ""),
        });
      } catch {
        results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => (window.getSelection ? String(window.getSelection()) : ""),
        });
      }
      if (Array.isArray(results)) {
        for (const frameRes of results) {
          const text = frameRes && frameRes.result ? String(frameRes.result).trim() : "";
          if (text) {
            grabbed = text;
            break;
          }
        }
      }
    }
  } catch {
    // Restricted pages like chrome:// fall through to clipboard fallback
  }

  if (grabbed) {
    allowedPii.clear();
    resetUnmaskedHandoffConfirmation();
    inputEl.value = safeSlice(grabbed, 8000);
    scrollToAudit();
    return;
  }

  try {
    if (navigator.clipboard && typeof navigator.clipboard.readText === "function") {
      const t = await navigator.clipboard.readText();
      if (t && t.trim()) {
        allowedPii.clear();
        resetUnmaskedHandoffConfirmation();
        inputEl.value = safeSlice(t, 8000);
        scrollToAudit();
        return;
      }
    }
  } catch {
    // Ignore clipboard rejection
  }

  showStatus("No text highlighted on this tab (or browser restricted page). Copy & paste manually.");
  inputEl.focus();
});

el("sample-btn").addEventListener("click", () => {
  allowedPii.clear();
  resetUnmaskedHandoffConfirmation();
  inputEl.value = SAMPLE_BRIEF;
  scrollToAudit();
});

el("clear-btn").addEventListener("click", () => {
  inputEl.value = "";
  allowedPii.clear();
  resetUnmaskedHandoffConfirmation();
  renderAll();
  if (typeof sectionSource.scrollIntoView === "function") {
    sectionSource.scrollIntoView({ behavior: "smooth", block: "start" });
  }
});

saveBaselineBtn.addEventListener("click", () => {
  const val = inputEl.value.trim();
  if (!val) {
    showStatus("Enter or grab a client message before pinning a baseline.");
    return;
  }
  baselineText = safeSlice(val, 8000);
  chrome.storage.local.set({ [BASELINE_KEY]: baselineText });
  if (baselineTimer) clearTimeout(baselineTimer);
  renderAll();
  updateBaselineUi(true);
  baselineTimer = setTimeout(() => {
    baselineTimer = null;
    updateBaselineUi(false);
  }, 1500);
});

clearBaselineBtn.addEventListener("click", () => {
  baselineText = "";
  chrome.storage.local.remove([BASELINE_KEY]);
  if (baselineTimer) {
    clearTimeout(baselineTimer);
    baselineTimer = null;
  }
  renderAll();
});

openFullBtn.addEventListener("click", () => {
  const text = safeSlice(inputEl.value, 8000);
  if (!text.trim()) return;
  if (!piiToggleEl.checked) {
    const sensitiveItems = detectPiiItems(text);
    if (sensitiveItems.length > 0 && !unmaskedHandoffConfirmed) {
      unmaskedHandoffConfirmed = true;
      openFullBtn.textContent = "Open Unmasked";
      renderPiiBar();
      return;
    }
  }
  resetUnmaskedHandoffConfirmation();
  const normalized = normalizeWorkspaceUrl(appUrlEl.value);
  if (!normalized.valid && urlStatusEl) {
    urlStatusEl.textContent = normalized.warning;
    urlStatusEl.classList.remove("hidden");
  }
  const piiRes = maskTextWithAllowlist(text, piiToggleEl.checked, allowedPii);
  const safeMasked = safeSlice(piiRes.masked, 8000);
  chrome.tabs.create({ url: `${normalized.url}#import=${toBase64Url(safeMasked)}` });
});

function isPendingForThisWindow(pendingWindowId) {
  if (pendingWindowId === null || pendingWindowId === undefined) return true;
  if (currentWindowId === null || currentWindowId === undefined) return false;
  return pendingWindowId === currentWindowId;
}

function consumePendingSelection(payload) {
  if (!payload || typeof payload !== "object" || !payload.text) return;
  if (!windowIdResolved) {
    deferredPendingSelection = payload;
    return;
  }
  if (!isPendingForThisWindow(payload.windowId)) return;
  const nonce = payload.nonce ? String(payload.nonce) : "";
  if (nonce) {
    if (nonce === lastConsumedNonce) return;
    if (latestRequestedNonce && nonce !== latestRequestedNonce) return;
    lastConsumedNonce = nonce;
  }
  allowedPii.clear();
  resetUnmaskedHandoffConfirmation();
  inputEl.value = safeSlice(String(payload.text), 8000);
  const requestedMode = payload.mode === "drift" ? "drift" : "audit";
  chrome.storage.local.remove([PENDING_KEY, LEGACY_STORAGE_KEY, LEGACY_MODE_KEY]);
  setMode(requestedMode);
  scrollToAudit();
}

async function resolveCurrentWindowId() {
  try {
    if (chrome.windows && typeof chrome.windows.getCurrent === "function") {
      const win = await chrome.windows.getCurrent();
      if (win && typeof win.id === "number") return win.id;
    }
  } catch {
    // Fallback below
  }
  try {
    if (chrome.tabs && typeof chrome.tabs.query === "function") {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && typeof tab.windowId === "number") return tab.windowId;
    }
  } catch {
    // Ignore
  }
  return null;
}

void resolveCurrentWindowId().then((winId) => {
  currentWindowId = winId;
  windowIdResolved = true;
  if (deferredPendingSelection) {
    const queued = deferredPendingSelection;
    deferredPendingSelection = null;
    if (queued.nonce) latestRequestedNonce = String(queued.nonce);
    consumePendingSelection(queued);
  }
  chrome.storage.local.get(
    [PENDING_KEY, LEGACY_STORAGE_KEY, LEGACY_MODE_KEY, URL_KEY, BASELINE_KEY, THEME_KEY],
    (data) => {
      const safeData = data || {};
      const prefersDark =
        window.matchMedia &&
        window.matchMedia("(prefers-color-scheme: dark)").matches;
      applyTheme(safeData[THEME_KEY] || (prefersDark ? "dark" : "light"), false);

      if (safeData[URL_KEY]) {
        appUrlEl.value = normalizeWorkspaceUrl(safeData[URL_KEY]).url;
      }
      if (safeData[BASELINE_KEY]) {
        baselineText = safeSlice(String(safeData[BASELINE_KEY]), 8000);
      }
      if (safeData[PENDING_KEY]) {
        if (safeData[PENDING_KEY].nonce) {
          latestRequestedNonce = String(safeData[PENDING_KEY].nonce);
        }
        consumePendingSelection(safeData[PENDING_KEY]);
      } else if (safeData[LEGACY_STORAGE_KEY]) {
        latestRequestedNonce = "legacy";
        consumePendingSelection({
          text: safeData[LEGACY_STORAGE_KEY],
          mode: safeData[LEGACY_MODE_KEY],
          windowId: null,
          nonce: "legacy",
        });
      } else {
        renderAll();
      }
    }
  );
});

// Sync settings, baseline, theme, and atomic window-scoped context-menu selections across all open Side Panels
if (chrome.storage && chrome.storage.onChanged) {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;

    if (changes[THEME_KEY] && changes[THEME_KEY].newValue) {
      applyTheme(String(changes[THEME_KEY].newValue), false);
    }

    if (changes[URL_KEY]) {
      const nextUrl = changes[URL_KEY].newValue
        ? normalizeWorkspaceUrl(changes[URL_KEY].newValue).url
        : DEFAULT_WORKSPACE_URL;
      appUrlEl.value = nextUrl;
      if (urlStatusEl) {
        urlStatusEl.textContent = "";
        urlStatusEl.classList.add("hidden");
      }
    }

    if (changes[BASELINE_KEY]) {
      baselineText = changes[BASELINE_KEY].newValue
        ? safeSlice(String(changes[BASELINE_KEY].newValue), 8000)
        : "";
      renderAll();
    }

    if (changes[PENDING_KEY] && changes[PENDING_KEY].newValue) {
      const incoming = changes[PENDING_KEY].newValue;
      if (incoming && incoming.nonce) {
        latestRequestedNonce = String(incoming.nonce);
      }
      consumePendingSelection(incoming);
    }
  });
}
