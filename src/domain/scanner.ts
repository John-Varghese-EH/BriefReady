export type VagueCategory =
  | "aesthetics"
  | "urgency"
  | "elastic_scope"
  | "comparisons"
  | "hidden_complexity"
  | "ownership"
  | "commercial_risk"
  | "custom_risk";

export interface LexicalMatch {
  id: string;
  start: number;
  end: number;
  term: string;
  category: VagueCategory;
  riskReason: string;
}

interface LexicalRule {
  category: VagueCategory;
  terms: string[];
  riskReason: string;
}

export const CATEGORY_LABELS: Record<VagueCategory, string> = {
  aesthetics: "Subjective Aesthetics",
  urgency: "Unanchored Urgency",
  elastic_scope: "Elastic Scope",
  comparisons: "Vague Comparison",
  hidden_complexity: "Hidden Complexity",
  ownership: "Unowned Responsibility",
  commercial_risk: "Commercial & Payment Risk",
  custom_risk: "Custom Studio Red Flag",
};

const LEXICAL_RULES: LexicalRule[] = [
  {
    category: "aesthetics",
    terms: [
      "modern",
      "clean",
      "sleek",
      "minimalist",
      "minimal",
      "aesthetic",
      "premium",
      "luxury",
      "professional",
      "catchy",
      "eye-catching",
      "stunning",
      "fresh",
      "slick",
      "beautiful",
      "attractive",
      "really good",
      "good looking",
      "looks good",
      "eye catching",
      "nice",
      "pop",
      "mast",
      "badiya",
      "badhiya",
      "jhakas",
      "shandar",
      "ekdum modern",
      "ekdum clean",
      "acchi si",
      "accha sa",
      "premium sa",
      "classy sa",
      "hatke",
    ],
    riskReason:
      "Subjective visual adjective without reference links, brand guidelines, or measurable criteria.",
  },
  {
    category: "urgency",
    terms: [
      "asap",
      "urgently",
      "urgent",
      "soon",
      "quickly",
      "fast",
      "rush",
      "immediately",
      "next week",
      "next month",
      "by friday",
      "this week",
      "tomorrow",
      "eod",
      "end of day",
      "right away",
      "kal tak",
      "kal shaam",
      "parso",
      "parso tak",
      "aaj hi",
      "aaj raat",
      "jaldi",
      "jaldi chahiye",
      "jaldi se",
      "fatafat",
      "turant",
      "is hafte",
      "agle hafte",
      "agle mahine",
      "ek do din mein",
      "do din mein",
      "teen din mein",
      "abhi chahiye",
    ],
    riskReason:
      "Relative or compressed timeline without a confirmed calendar date, milestone plan, or dependency sign-off.",
  },
  {
    category: "elastic_scope",
    terms: [
      "etc.",
      "etc",
      "and more",
      "and so on",
      "and all",
      "simple",
      "basic",
      "small",
      "quick",
      "just a",
      "few pages",
      "couple of",
      "roughly",
      "around",
      "something like",
      "whatever",
      "full flexibility",
      "complete flexibility",
      "flexible",
      "and stuff",
      "and things",
      "standard",
      "regular",
      "bas chota sa",
      "chota sa",
      "chhota sa",
      "thoda bahut",
      "wagera",
      "wagerah",
      "vagera",
      "baki sab",
      "baaki sab",
      "ekdum simple",
      "bilkul simple",
      "zyada kuch nahi",
      "jyada kuch nahi",
      "lagbhag",
      "karib",
      "kareeb",
      "aas paas",
      "motamoti",
      "mota moti",
      "normal sa",
    ],
    riskReason:
      "Open-ended or minimizing phrasing that often conceals unpriced pages, states, or edge cases.",
  },
  {
    category: "comparisons",
    terms: [
      "like uber",
      "like airbnb",
      "like amazon",
      "like zomato",
      "like swiggy",
      "like stripe",
      "like apple",
      "like notion",
      "like instagram",
      "similar to",
      "inspired by",
      "uber for",
      "airbnb for",
      "same to same",
      "bilkul waisa",
      "uske jaisa",
      "swiggy jaisa",
      "zomato jaisa",
      "amazon jaisa",
      "uber jaisa",
      "flipkart jaisa",
      "blinkit jaisa",
      "olx jaisa",
      "instagram jaisa",
    ],
    riskReason:
      "Product comparison without specifying which exact flows, roles, or features are actually in scope.",
  },
  {
    category: "hidden_complexity",
    terms: [
      "mobile friendly",
      "mobile-friendly",
      "responsive",
      "dynamic website",
      "dynamic site",
      "dynamic web app",
      "ios and android",
      "android and ios",
      "cross-platform",
      "online ordering",
      "booking alerts",
      "booking system",
      "booking",
      "multi-vendor",
      "marketplace",
      "e-commerce",
      "ecommerce",
      "admin panel",
      "admin dashboard",
      "real-time",
      "realtime",
      "authentication",
      "integrations",
      "notifications",
      "dashboard",
      "payment gateway",
      "checkout",
      "payments",
      "payment",
      "analytics",
      "chatbot",
      "login",
      "auth",
      "seo",
      "cms",
      "sync",
      "erp",
      "crm",
      "multilingual",
      "multi-language",
      "user roles",
      "role-based access",
      "file uploads",
      "file upload",
      "search and filter",
      "filters",
      "whatsapp bot",
      "upi payment",
      "upi integration",
      "gst billing",
      "gst invoice",
      "delivery tracking",
      "live tracking",
      "vendor panel",
      "seller dashboard",
      "otp login",
      "kyc",
      "kyc verification",
      "sms alerts",
      "whatsapp alerts",
    ],
    riskReason:
      "High-effort technical capability mentioned casually without specifying providers, roles, or acceptance scope.",
  },
  {
    category: "ownership",
    terms: [
      "you handle",
      "you manage",
      "you figure out",
      "you decide",
      "up to you",
      "take care of",
      "dont know how",
      "don't know how",
      "we will see",
      "not sure",
      "someone will",
      "we can figure",
      "hopefully",
      "probably",
      "maybe",
      "later",
      "tbd",
      "tba",
      "aap dekh lo",
      "aap dekh lena",
      "tum dekh lo",
      "aap sambhal lo",
      "aap handle kar lo",
      "baad mein dekhenge",
      "baad me dekhenge",
      "baad mein bhejunga",
      "baad me bhejunga",
      "dekh lenge",
      "soch ke bataunga",
      "pata nahi",
      "khud dekh lo",
    ],
    riskReason:
      "Ambiguous ownership for copy, assets, hosting, or decisions that can stall delivery.",
  },
  {
    category: "commercial_risk",
    terms: [
      "revenue share",
      "rev share",
      "profit share",
      "deferred payment",
      "pay when it launches",
      "pay after launch",
      "pay after funding",
      "after we raise",
      "contingent on",
      "unpaid trial",
      "free mockup",
      "free prototype",
      "free demo",
      "discount for portfolio",
      "portfolio piece",
      "promise more work",
      "lots of future work",
      "small budget for now",
      "tight budget",
      "no budget right now",
      "unlimited revisions",
      "make changes until",
      "thoda sasta",
      "sasta kar do",
      "kam kar do",
      "discount de do",
      "baad mein pay",
      "baad me pay",
      "launch ke baad payment",
      "kam budget",
      "budget tight hai",
      "free sample",
      "pehle demo bana do",
      "aage aur kaam dunga",
      "unlimited changes",
      "paisa baad mein",
    ],
    riskReason:
      "Payment, revision, or commercial terms that shift delivery risk onto the freelancer without guaranteed compensation.",
  },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildStage1AnchorSummary(text: string): string {
  const matches = scanAmbiguities(text);
  const vaguePhrases = Array.from(
    new Set(matches.map((m) => m.term.trim()).filter(Boolean))
  ).slice(0, 12);

  const budgetMatches = Array.from(
    text.matchAll(
      /(?:₹|\$|€|£|rs\.?|inr|usd|eur|gbp)?\s*\d[\d,]*(?:\.\d+)?\s*(?:k|K|lakh|lakhs|lac|lacs|cr|crore|crores|thousand|hazaar|hazar|million|m)?(?:\s*(?:rupees|rupee|rupaye|rupay|rs\.?|inr))?(?:\s*(?:-|to)\s*(?:₹|\$|€|£|rs\.?|inr|usd|eur|gbp)?\s*\d[\d,]*(?:\.\d+)?\s*(?:k|K|lakh|lakhs|lac|lacs|cr|crore|crores|thousand|hazaar|hazar|million|m)?(?:\s*(?:rupees|rupee|rupaye|rupay|rs\.?|inr))?)?/gi
    )
  )
    .map((m) => m[0].trim())
    .filter((v) => /\d/.test(v))
    .slice(0, 8);

  const dateMatches = Array.from(
    text.matchAll(
      /\b(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s*\d{0,4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2}\s*\d{0,4}|\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})\b/gi
    )
  )
    .map((m) => m[0].trim())
    .slice(0, 8);

  const relativeTimelines = Array.from(
    new Set(
      matches
        .filter((m) => m.category === "urgency")
        .map((m) => m.term.trim())
        .filter(Boolean)
    )
  ).slice(0, 8);

  const integrations = Array.from(
    new Set(
      Array.from(
        text.matchAll(
          /\b(?:razorpay|stripe|paypal|whatsapp|figma|erp|crm|shopify|wordpress|firebase|supabase|google maps|twilio|slack|zapier|hubspot|mailchimp|amplitude|mixpanel|sentry|posthog|clerk|auth0|resend|sendgrid|algolia|intercom|zendesk|linear|jira|notion|github|aws|cloudflare|phonepe|paytm|cashfree|shiprocket|upi)\b/gi
        )
      ).map((m) => m[0].trim())
    )
  ).slice(0, 12);

  const lines = [
    "STAGE 1 DETERMINISTIC ANCHORS (read-only evidence; do not invent facts beyond these):",
    `- Budgets/figures: ${budgetMatches.length ? budgetMatches.join(", ") : "none detected"}`,
    `- Calendar dates: ${dateMatches.length ? dateMatches.join(", ") : "none detected"}`,
    `- Relative timelines: ${relativeTimelines.length ? relativeTimelines.join(", ") : "none detected"}`,
    `- Integrations: ${integrations.length ? integrations.join(", ") : "none detected"}`,
    `- Vague phrases: ${vaguePhrases.length ? vaguePhrases.join(", ") : "none detected"}`,
  ];
  return lines.join("\n");
}

export function hasExactCalendarDate(text: string): boolean {
  const MONTH_NAMES =
    "(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)";
  const exactDateRe = new RegExp(
    `\\b(?:(?:0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?\\s+${MONTH_NAMES}(?:,?\\s+\\d{4})?|${MONTH_NAMES}\\s+(?:0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])|(?:0?[1-9]|[12]\\d|3[01])[/-](?:0?[1-9]|1[0-2])[/-]\\d{2,4})\\b`,
    "gi"
  );
  for (const dm of text.matchAll(exactDateRe)) {
    if (dm.index === undefined) continue;
    const candidate = dm[0];
    if (/^may\s+\d{1,2}$/i.test(candidate)) {
      const afterDate = text.slice(
        dm.index + candidate.length,
        dm.index + candidate.length + 14
      );
      if (/^\s+(?:weeks?|days?|months?|hours?|pages?|users?|people)\b/i.test(afterDate)) {
        continue;
      }
    }
    return true;
  }
  return false;
}

export function scanAmbiguities(
  text: string,
  customRiskTerms: string[] = []
): LexicalMatch[] {
  if (!text.trim()) return [];

  const candidates: LexicalMatch[] = [];

  const allRules: LexicalRule[] =
    customRiskTerms.length > 0
      ? [
          ...LEXICAL_RULES,
          {
            category: "custom_risk",
            terms: customRiskTerms.map((t) => t.trim()).filter(Boolean),
            riskReason:
              "Flagged by your custom studio red-flag watchlist in Settings.",
          },
        ]
      : LEXICAL_RULES;

  for (const rule of allRules) {
    for (const term of rule.terms) {
      const escaped = escapeRegex(term);
      const startsWithAsciiWord = /^[a-zA-Z0-9_]/.test(term);
      const endsWithAsciiWord = /[a-zA-Z0-9_]$/.test(term);
      const prefix = startsWithAsciiWord ? "\\b" : "(?<![\\p{L}\\p{N}_])";
      const suffix = endsWithAsciiWord ? "\\b" : "(?![\\p{L}\\p{N}_])";
      const pattern = new RegExp(`${prefix}${escaped}${suffix}`, "giu");

      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        // Skip "Regular" when it refers to a typography font weight (e.g., "Inter Regular (400)" or "Inter (Regular 400)")
        if (term.toLowerCase() === "regular") {
          const before = text.slice(Math.max(0, match.index - 2), match.index);
          const after = text.slice(match.index + match[0].length, match.index + match[0].length + 12);
          if (
            /^\s*\(\s*[1-9]00\s*\)/.test(after) ||
            (/\(\s*$/.test(before) && /^\s*[1-9]00\s*\)/.test(after))
          ) {
            continue;
          }
        }
        candidates.push({
          id: `lex-${match.index}-${match.index + match[0].length}`,
          start: match.index,
          end: match.index + match[0].length,
          term: match[0],
          category: rule.category,
          riskReason: rule.riskReason,
        });
        if (match.index === pattern.lastIndex) {
          pattern.lastIndex++;
        }
      }
    }
  }

  const regexRules: Array<{
    pattern: RegExp;
    category: VagueCategory;
    riskReason: string;
  }> = [
    {
      pattern:
        /\b(?:next|within|in\s+under|in)\s+\d+\s+(?:hour|hours|day|days|week|weeks)\b/gi,
      category: "urgency",
      riskReason:
        "Relative or compressed timeline without a confirmed calendar date, milestone plan, or dependency sign-off.",
    },
    {
      pattern:
        /\bby\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi,
      category: "urgency",
      riskReason:
        "Relative weekday deadline without a confirmed calendar date and dependency sign-off.",
    },
    {
      pattern:
        /\b\d+\s+(?:din|dino|ghante|ghanto|hafte|hafto)\s+(?:mein|me|ke\s+andar|tak)\b/gi,
      category: "urgency",
      riskReason:
        "Relative Hinglish duration without a fixed calendar launch date or asset handover milestone.",
    },
    {
      pattern: /\b(?:kal|parso)\s+(?:subah|shaam|raat|tak)\b/gi,
      category: "urgency",
      riskReason:
        "Compressed Hinglish relative deadline without a confirmed calendar date or revision window.",
    },
  ];

  for (const rule of regexRules) {
    let match: RegExpExecArray | null;
    while ((match = rule.pattern.exec(text)) !== null) {
      candidates.push({
        id: `lex-${match.index}-${match.index + match[0].length}`,
        start: match.index,
        end: match.index + match[0].length,
        term: match[0],
        category: rule.category,
        riskReason: rule.riskReason,
      });
      if (match.index === rule.pattern.lastIndex) {
        rule.pattern.lastIndex++;
      }
    }
  }

  candidates.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return b.end - b.start - (a.end - a.start);
  });

  const nonOverlapping: LexicalMatch[] = [];
  let cursor = 0;

  for (const item of candidates) {
    if (item.start >= cursor) {
      nonOverlapping.push(item);
      cursor = item.end;
    }
  }

  return nonOverlapping;
}
