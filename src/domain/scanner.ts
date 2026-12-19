export type VagueCategory =
  | "aesthetics"
  | "urgency"
  | "elastic_scope"
  | "comparisons"
  | "hidden_complexity"
  | "ownership"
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
      "nice",
      "pop",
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
      "flexible",
      "standard",
      "regular",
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
      "online ordering",
      "multi-vendor",
      "marketplace",
      "admin panel",
      "real-time",
      "realtime",
      "authentication",
      "integrations",
      "notifications",
      "dashboard",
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
    ],
    riskReason:
      "High-effort technical capability mentioned casually without specifying providers, roles, or acceptance scope.",
  },
  {
    category: "ownership",
    terms: [
      "you handle",
      "you decide",
      "up to you",
      "take care of",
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
    ],
    riskReason:
      "Ambiguous ownership for copy, assets, hosting, or decisions that can stall delivery.",
  },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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
      const endsWithPunct = /[^a-zA-Z0-9]$/.test(term);
      const pattern = endsWithPunct
        ? new RegExp(`\\b${escaped}`, "gi")
        : new RegExp(`\\b${escaped}\\b`, "gi");

      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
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
