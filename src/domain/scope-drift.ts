import { extractDesignTokens } from "./design-tokens";
import { scanAmbiguities } from "./scanner";

export type DriftKind =
  | "new_feature"
  | "new_integration"
  | "timeline_shift"
  | "budget_change"
  | "design_addition"
  | "scope_minimizer";

export type DriftSeverity = "high" | "medium" | "low";

export interface ScopeDriftItem {
  id: string;
  kind: DriftKind;
  severity: DriftSeverity;
  term: string;
  reason: string;
}

export interface ScopeDriftReport {
  items: ScopeDriftItem[];
  highCount: number;
  mediumCount: number;
  lowCount: number;
  verdict: "No Drift Detected" | "Minor Clarification" | "Change Order Required";
  recommendedAction: string;
  estimatedBufferPct: number;
}

const INTEGRATION_RE =
  /\b(?:razorpay|stripe|paypal|whatsapp|figma|erp|crm|shopify|wordpress|firebase|supabase|google maps|twilio|slack|zapier|hubspot|mailchimp|notion|airtable|analytics|amplitude|mixpanel|sentry|posthog|segment|datadog|clerk|auth0|resend|sendgrid|algolia|intercom|zendesk|linear|jira|github|aws|cloudflare)\b/gi;

const BUDGET_UNIT = "(?:k|lakh|lakhs|lac|lacs|cr|crore|crores|thousand|million|m)\\b";
const BUDGET_CUR_PREFIX = "(?:₹|\\$|€|£|\\b(?:rs\\.?|inr|usd|eur|gbp)\\b)";
const BUDGET_CUR_SUFFIX =
  "(?:\\b(?:rupees|rupee|rs\\.?|inr|dollars|dollar|usd|euros|euro|eur|pounds|pound|gbp)\\b|\\/-)";

const BUDGET_RE = new RegExp(
  `(?:${BUDGET_CUR_PREFIX}\\s?\\d+(?:,\\d{2,3})*(?:\\.\\d+)?(?:\\s?${BUDGET_UNIT})?|(?<![\\d,])\\d+(?:,\\d{2,3})*(?:\\.\\d+)?(?:\\s?${BUDGET_UNIT})?\\s*${BUDGET_CUR_SUFFIX}|(?<![\\d,])\\d+(?:,\\d{2,3})*(?:\\.\\d+)?\\s?(?:lakh|lakhs|lac|lacs|cr|crore|crores|thousand|million)\\b)`,
  "gi"
);

const MONTH_NAMES =
  "(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)";
const CALENDAR_DATE_RE = new RegExp(
  `\\b(?:(?:0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?\\s+${MONTH_NAMES}(?:,?\\s+\\d{4})?|${MONTH_NAMES}\\s+(?:0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])|(?:0?[1-9]|[12]\\d|3[01])[/-](?:0?[1-9]|1[0-2])[/-]\\d{2,4})\\b`,
  "gi"
);

const MINIMIZER_RE =
  /\b(?:small change|quick tweak|tiny tweak|just add|just one more|minor addition|quick addition|easy fix|also add|can you also|one small thing|while you're at it)\b/gi;

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasWholeWordInText(text: string, term: string): boolean {
  const trimmed = term.trim();
  if (!trimmed) return false;
  const escaped = escapeRegex(trimmed);
  const startBoundary = /^[a-zA-Z0-9_]/.test(trimmed) ? "\\b" : "";
  const endBoundary = /[a-zA-Z0-9_]$/.test(trimmed) ? "\\b" : "";
  return new RegExp(`${startBoundary}${escaped}${endBoundary}`, "i").test(text);
}

function normalizeBudgetToken(raw: string): string {
  return raw
    .trim()
    .replace(/[,.;:!?]+$/, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function analyzeScopeDrift(
  baselineText: string,
  followUpText: string
): ScopeDriftReport {
  const items: ScopeDriftItem[] = [];
  const seenKeys = new Set<string>();
  const seenFeatureOrIntegrationTerms = new Set<string>();

  const add = (item: Omit<ScopeDriftItem, "id">) => {
    const termLower = item.term.toLowerCase();
    if (item.kind === "new_feature" || item.kind === "new_integration") {
      if (seenFeatureOrIntegrationTerms.has(termLower)) return;
      seenFeatureOrIntegrationTerms.add(termLower);
    }
    const key = `${item.kind}:${termLower}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    items.push({ ...item, id: `drift-${items.length + 1}` });
  };

  if (!followUpText.trim()) {
    return {
      items: [],
      highCount: 0,
      mediumCount: 0,
      lowCount: 0,
      verdict: "No Drift Detected",
      recommendedAction: "Paste a follow-up client message to check for out-of-scope additions.",
      estimatedBufferPct: 0,
    };
  }

  // Extract baseline term sets with word boundaries so substrings ("45,000" vs "5,000",
  // "author" vs "auth", "interpret" vs "erp", "breakfast" vs "fast") never mask real drift.
  const baselineLex = scanAmbiguities(baselineText);
  const baselineFeatureTerms = new Set(
    baselineLex
      .filter((m) => m.category === "hidden_complexity")
      .map((m) => m.term.toLowerCase())
  );
  const baselineUrgencyTerms = new Set(
    baselineLex
      .filter((m) => m.category === "urgency")
      .map((m) => m.term.toLowerCase())
  );
  const baselineIntegrations = new Set(
    Array.from(baselineText.matchAll(INTEGRATION_RE)).map((m) =>
      m[0].toLowerCase()
    )
  );
  const baselineBudgets = new Set(
    Array.from(baselineText.matchAll(BUDGET_RE)).map((m) =>
      normalizeBudgetToken(m[0])
    )
  );
  const baselineDates = new Set(
    Array.from(baselineText.matchAll(CALENDAR_DATE_RE)).map((m) =>
      m[0].trim().replace(/\s+/g, " ").toLowerCase()
    )
  );

  // 1. New capabilities and urgency shifts via Stage 1 lexical scanner
  const followUpLex = scanAmbiguities(followUpText);
  for (const m of followUpLex) {
    const termLower = m.term.toLowerCase();
    if (
      m.category === "hidden_complexity" &&
      !baselineFeatureTerms.has(termLower) &&
      !hasWholeWordInText(baselineText, m.term)
    ) {
      add({
        kind: "new_feature",
        severity: "high",
        term: m.term,
        reason: "New functional capability requested that was not present in the agreed baseline.",
      });
    } else if (
      m.category === "urgency" &&
      !baselineUrgencyTerms.has(termLower) &&
      !hasWholeWordInText(baselineText, m.term)
    ) {
      const ctxStart = Math.max(0, m.start - 36);
      const ctxEnd = Math.min(followUpText.length, m.end + 24);
      const context = followUpText.slice(ctxStart, ctxEnd);
      const isAssetSend = /\b(?:send|share|email|upload|forward)\b[^.\n]{0,28}\b(?:logo|file|asset|photo|image|doc|pdf|copy|text)\b/i.test(
        context
      );
      const isDeadlineShift = /\b(?:launch|deliver|deadline|live|ready|finish|push|move|due|need it|done|release|ship|go live)\b/i.test(
        context
      );
      if (isAssetSend && !isDeadlineShift) {
        continue;
      }
      add({
        kind: "timeline_shift",
        severity: isDeadlineShift ? "high" : "medium",
        term: m.term,
        reason: "New or compressed delivery timeline introduced after the baseline brief.",
      });
    }
  }

  // 1b. Calendar deadline shifts (e.g. "Launch on 15 March 2027" -> "moved up to 1 February 2027")
  for (const m of followUpText.matchAll(CALENDAR_DATE_RE)) {
    const rawDate = m[0].trim();
    const normDate = rawDate.replace(/\s+/g, " ").toLowerCase();
    if (!baselineDates.has(normDate)) {
      add({
        kind: "timeline_shift",
        severity: "high",
        term: rawDate,
        reason: "New target calendar date differs from the agreed baseline schedule.",
      });
    }
  }

  // 2. New third-party integrations (deduplicated against new_feature)
  for (const m of followUpText.matchAll(INTEGRATION_RE)) {
    const term = m[0];
    if (!baselineIntegrations.has(term.toLowerCase())) {
      add({
        kind: "new_integration",
        severity: "high",
        term,
        reason: "New third-party integration requires API setup, credentials, and QA outside the baseline.",
      });
    }
  }

  // 3. New or changed budget/price figures (exact normalized token comparison)
  for (const m of followUpText.matchAll(BUDGET_RE)) {
    const term = m[0].trim().replace(/[,.;:!?]+$/, "").trim();
    if (!term) continue;
    if (!baselineBudgets.has(normalizeBudgetToken(term))) {
      add({
        kind: "budget_change",
        severity: "medium",
        term,
        reason: "New budget or fee figure appears in the follow-up. Confirm whether it replaces or adds to the baseline.",
      });
    }
  }

  // 4. New design tokens (colors and fonts)
  const baseTokens = extractDesignTokens(baselineText);
  const nextTokens = extractDesignTokens(followUpText);
  const baseColors = new Set(baseTokens.uniqueColors.map((c) => c.toLowerCase()));
  const baseFonts = new Set(baseTokens.uniqueFonts.map((f) => f.toLowerCase()));

  for (const c of nextTokens.uniqueColors) {
    if (!baseColors.has(c.toLowerCase())) {
      add({
        kind: "design_addition",
        severity: "low",
        term: c,
        reason: "New color token introduced after baseline sign-off.",
      });
    }
  }
  for (const f of nextTokens.uniqueFonts) {
    if (!baseFonts.has(f.toLowerCase())) {
      add({
        kind: "design_addition",
        severity: "low",
        term: f,
        reason: "New font family introduced after baseline sign-off.",
      });
    }
  }

  // 5. Scope-minimizing phrases ("just add", "one small thing")
  for (const m of followUpText.matchAll(MINIMIZER_RE)) {
    add({
      kind: "scope_minimizer",
      severity: "medium",
      term: m[0],
      reason: "Minimizing phrasing often disguises unpriced engineering, design, or QA effort.",
    });
  }

  const highCount = items.filter((i) => i.severity === "high").length;
  const mediumCount = items.filter((i) => i.severity === "medium").length;
  const lowCount = items.filter((i) => i.severity === "low").length;

  const verdict: ScopeDriftReport["verdict"] =
    highCount > 0
      ? "Change Order Required"
      : mediumCount > 0 || lowCount > 0
        ? "Minor Clarification"
        : "No Drift Detected";

  const estimatedBufferPct = Math.min(
    60,
    highCount * 15 + mediumCount * 8 + lowCount * 3
  );

  const recommendedAction =
    verdict === "Change Order Required"
      ? `Pause work on new items and send a written Change Order before proceeding. Suggested buffer: +${estimatedBufferPct}%.`
      : verdict === "Minor Clarification"
        ? "Confirm the updated details in writing so timeline expectations stay aligned."
        : "Follow-up message aligns with the agreed baseline terms.";

  return {
    items,
    highCount,
    mediumCount,
    lowCount,
    verdict,
    recommendedAction,
    estimatedBufferPct,
  };
}

export function formatChangeOrderMessage(
  projectTitle: string,
  report: ScopeDriftReport
): string {
  if (report.items.length === 0) {
    return `Hi! Reviewed your latest message for ${projectTitle}. Everything aligns with our agreed baseline scope.`;
  }

  const highItems = report.items
    .filter((i) => i.severity === "high" || i.kind === "budget_change")
    .slice(0, 6);
  const displayItems = highItems.length > 0 ? highItems : report.items.slice(0, 5);

  const lines: string[] = [
    `Hi! Thanks for the update on ${projectTitle}.`,
    "",
    "To keep our delivery schedule and agreed quote on track, I flagged a few items that are outside our baseline brief:",
    "",
    ...displayItems.map((i, idx) => `${idx + 1}. "${i.term}": ${i.reason}`),
    "",
    `Happy to include these as a quick Phase 2 / Change Order (estimated impact: +${report.estimatedBufferPct}% effort buffer). Should I share a revised quote and timeline, or keep the current scope as-is?`,
  ];
  return lines.join("\n");
}
