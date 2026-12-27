import { PILLAR_KEYS, type PillarKey } from "./schemas";
import type { CompiledBrief } from "./verifier";

export interface RequirementPoint {
  pillar: PillarKey;
  label: string;
  point: string;
  status: "confirmed" | "unclear" | "missing";
}

export interface ClientIntentItem {
  phrase: string;
  plainMeaning: string;
}

export interface PlainEnglishSummary {
  oneLiner: string;
  requirements: RequirementPoint[];
  whatClientMeant: ClientIntentItem[];
}

export const SHORT_PILLAR_LABELS: Record<PillarKey, string> = {
  deliverables: "What to Build",
  features: "Key Features",
  content_ownership: "Copy & Assets",
  exact_deadline: "Timeline",
  constraints: "Budget",
  definition_of_done: "Sign-Off & Revisions",
};

const MISSING_FALLBACKS: Record<PillarKey, string> = {
  deliverables: "Not specified yet (confirm exact pages or screens).",
  features: "No concrete user flows or integrations listed yet.",
  content_ownership: "Not stated who provides copy, photos, and accounts.",
  exact_deadline: "No launch date or milestone schedule given yet.",
  constraints: "No budget figure or hard price cap stated yet.",
  definition_of_done: "No revision limit or sign-off rule agreed yet.",
};

const PHRASE_TRANSLATIONS: Array<{ match: RegExp; meaning: string }> = [
  {
    match: /\bdynamic\s+(?:website|site|web\s+app)\b/i,
    meaning:
      "They want to update content themselves, which requires a CMS or backend database.",
  },
  {
    match: /\breal-?time\b/i,
    meaning:
      "They expect instant live updates without page refresh, needing WebSockets or push infrastructure.",
  },
  {
    match: /\b(?:ios\s+and\s+android|android\s+and\s+ios|cross-platform)\b/i,
    meaning:
      "They want native or cross-platform mobile apps for both Apple and Google app stores.",
  },
  {
    match: /\b(?:online\s+ordering|e-?commerce|checkout|payments?|razorpay|stripe)\b/i,
    meaning:
      "Requires cart, order states, payment gateway keys, and refund/failure handling.",
  },
  {
    match: /\b(?:booking|scheduling|appointment)\b/i,
    meaning:
      "Needs calendar availability rules, time-slot conflict checks, and confirmation alerts.",
  },
  {
    match: /\b(?:admin\s+panel|dashboard|role-based|user\s+roles)\b/i,
    meaning:
      "Needs separate login permissions, staff views, and backend data management screens.",
  },
  {
    match: /\b(?:multi-vendor|marketplace|erp|crm)\b/i,
    meaning:
      "Multi-party software architecture with vendor accounts, payouts, or external data sync.",
  },
  {
    match: /\b(?:you\s+handle|you\s+write|you\s+manage|you\s+decide|up\s+to\s+you)\b/i,
    meaning:
      "They expect you to create copy, photos, or decisions unless you price it separately.",
  },
  {
    match: /\b(?:full\s+(?:creative\s+)?flexibility|etc\.?|and\s+more|and\s+stuff|few\s+pages)\b/i,
    meaning:
      "Open-ended scope list; lock exact page count and revision rounds before quoting.",
  },
  {
    match: /\b(?:modern|clean|sleek|minimal|attractive|premium|really\s+good|nice)\b/i,
    meaning:
      "Subjective look-and-feel wish; ask for 2 to 3 example websites to align visual taste.",
  },
  {
    match: /\b(?:like\s+(?:uber|airbnb|amazon|instagram|zomato|swiggy|notion|apple))\b/i,
    meaning:
      "High-level product analogy; confirm which exact screens are actually in Phase 1.",
  },
  {
    match: /\b(?:asap|urgent|urgently|next\s+\d+\s+days?|within\s+\d+\s+days?|in\s+under\s+\d+\s+days?|by\s+(?:friday|tomorrow|monday)|next\s+(?:week|month)|kal\s+tak|kal\s+shaam|parso|parso\s+tak|aaj\s+hi|aaj\s+raat|fatafat|turant|jaldi(?:\s+chahiye|\s+se)?|is\s+hafte|agle\s+hafte|agle\s+mahine|\d+\s+(?:din|ghante|hafte)\s+(?:mein|me|tak))\b/i,
    meaning:
      "Tight or relative time target with no fixed calendar date or asset-delivery dependency.",
  },
  {
    match: /\b(?:same\s+to\s+same|bilkul\s+waisa|uske\s+jaisa|(?:swiggy|zomato|amazon|uber|flipkart|blinkit|olx|instagram)\s+jaisa)\b/i,
    meaning:
      "Informal reference comparison to a large product; confirm the exact MVP screens in Phase 1.",
  },
  {
    match: /\b(?:aap\s+dekh\s+lo|aap\s+dekh\s+lena|tum\s+dekh\s+lo|aap\s+sambhal\s+lo|aap\s+handle\s+kar\s+lo|khud\s+dekh\s+lo|baad\s+mein?\s+dekhenge|dekh\s+lenge|soch\s+ke\s+bataunga)\b/i,
    meaning:
      "Responsibility for content, decisions, or assets is left unassigned and can block launch.",
  },
  {
    match: /\b(?:wagera|wagerah|vagera|thoda\s+bahut|baki\s+sab|baaki\s+sab|bas\s+chota\s+sa|chh?ota\s+sa|ekdum\s+simple|bilkul\s+simple|zyada\s+kuch\s+nahi|lagbhag|kareeb|karib|aas\s+paas|motamoti|mota\s+moti)\b/i,
    meaning:
      "Open-ended Hinglish scope phrasing; lock exact deliverables and page counts before quoting.",
  },
  {
    match: /\b(?:thoda\s+sasta|sasta\s+kar\s+do|kam\s+kar\s+do|discount\s+de\s+do|kam\s+budget|budget\s+tight\s+hai|baad\s+mein?\s+pay|launch\s+ke\s+baad\s+payment|free\s+sample|pehle\s+demo\s+bana\s+do|aage\s+aur\s+kaam\s+dunga|unlimited\s+changes|paisa\s+baad\s+mein)\b/i,
    meaning:
      "Commercial risk around pricing, unpaid pre-work, or deferred payment; lock milestone payment terms upfront.",
  },
  {
    match: /\b(?:upi\s+payment|upi\s+integration|gst\s+billing|gst\s+invoice|whatsapp\s+bot|whatsapp\s+alerts|delivery\s+tracking|live\s+tracking|vendor\s+panel|seller\s+dashboard|otp\s+login|kyc(?:\s+verification)?)\b/i,
    meaning:
      "Requires third-party Indian APIs, compliance/KYC flows, or multi-role backend panels that add real engineering time.",
  },
  {
    match: /\b(?:mast|badiya|badhiya|jhakas|shandar|ekdum\s+modern|ekdum\s+clean|acchi\s+si|accha\s+sa|premium\s+sa|classy\s+sa|hatke)\b/i,
    meaning:
      "Subjective Hinglish look-and-feel request; collect 2 to 3 visual reference links before designing.",
  },
];

function trimToConcisePoint(text: string, maxLen = 110): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 3).trimEnd()}...`;
}

export function buildPlainEnglishBrief(brief: CompiledBrief): PlainEnglishSummary {
  const requirements: RequirementPoint[] = [];

  for (const pillar of PILLAR_KEYS) {
    const pillarItems = brief.items.filter((i) => i.pillar === pillar);
    const label = SHORT_PILLAR_LABELS[pillar];

    if (pillarItems.length === 0 || pillarItems.every((i) => i.status === "missing")) {
      requirements.push({
        pillar,
        label,
        point: MISSING_FALLBACKS[pillar],
        status: "missing",
      });
      continue;
    }

    const active = pillarItems.filter((i) => i.status !== "missing");
    const allResolved = active.every(
      (i) => i.status === "confirmed" || i.status === "user_confirmed"
    );
    const primary = active[0];
    const extraCount = active.length - 1;
    const basePoint = primary.claim.replace(/^Deliver\s+/i, "Build ");
    const point =
      extraCount > 0
        ? trimToConcisePoint(`${basePoint} (+${extraCount} more)`)
        : trimToConcisePoint(basePoint);

    requirements.push({
      pillar,
      label,
      point,
      status: allResolved ? "confirmed" : "unclear",
    });
  }

  const whatClientMeant: ClientIntentItem[] = [];
  const seenMeanings = new Set<string>();
  const addMeaning = (phrase: string, plainMeaning: string) => {
    const key = plainMeaning.toLowerCase();
    if (seenMeanings.has(key) || whatClientMeant.length >= 6) return;
    seenMeanings.add(key);
    whatClientMeant.push({ phrase: phrase.trim(), plainMeaning });
  };

  // 1. Prioritize high-impact intent translations: contradictions, unclear budget, ownership, hidden complexity, urgency, elastic scope, aesthetics
  for (const c of brief.contradictions) {
    addMeaning(
      `${c.quoteA} vs ${c.quoteB}`,
      "These two asks conflict with each other; agree on scope or timeline before starting."
    );
  }

  const budgetItem = brief.items.find(
    (i) => i.pillar === "constraints" && i.status === "unclear" && i.verbatimQuote
  );
  if (budgetItem?.verbatimQuote) {
    addMeaning(
      budgetItem.verbatimQuote,
      "Rough ballpark or range, not a confirmed fixed budget or tax-inclusive cap."
    );
  }

  const categoryPriority: Record<string, number> = {
    commercial_risk: 0,
    ownership: 1,
    hidden_complexity: 2,
    urgency: 3,
    comparisons: 4,
    elastic_scope: 5,
    custom_risk: 6,
    aesthetics: 7,
  };
  const prioritizedLex = [...brief.lexicalMatches].sort(
    (a, b) => (categoryPriority[a.category] ?? 9) - (categoryPriority[b.category] ?? 9)
  );
  for (const lex of prioritizedLex) {
    const rule = PHRASE_TRANSLATIONS.find((r) => r.match.test(lex.term));
    if (rule) {
      addMeaning(lex.term, rule.meaning);
    }
  }

  // 3. Fallback when brief is already clear and has no vague triggers
  if (whatClientMeant.length === 0) {
    const missingLabels = requirements
      .filter((r) => r.status === "missing")
      .map((r) => r.label.toLowerCase());
    if (missingLabels.length > 0) {
      addMeaning(
        "Unstated details",
        `The client left out ${missingLabels.join(", ")}. Confirm these before quoting a fixed price.`
      );
    } else {
      addMeaning(
        "Clear request",
        "The client stated their core scope clearly with no major hidden-complexity buzzwords."
      );
    }
  }

  const confirmedCount = requirements.filter((r) => r.status === "confirmed").length;
  const openCount = requirements.length - confirmedCount;
  const oneLiner =
    openCount === 0
      ? "All 6 core scope areas are clearly stated and ready to quote."
      : `${confirmedCount} of 6 scope areas are clear; ${openCount} still need confirmation before quoting.`;

  return {
    oneLiner,
    requirements,
    whatClientMeant,
  };
}

export function formatPlainEnglishText(
  summary: PlainEnglishSummary,
  projectTitle: string
): string {
  const lines: string[] = [
    `${projectTitle} - Plain-English Summary`,
    summary.oneLiner,
    "",
    "Requirements (Point-Wise):",
  ];
  for (const req of summary.requirements) {
    const tag =
      req.status === "confirmed"
        ? "[Clear]"
        : req.status === "unclear"
          ? "[Needs Clarification]"
          : "[Missing]";
    lines.push(`- ${tag} ${req.label}: ${req.point}`);
  }
  lines.push("", "What the Client Actually Meant:");
  for (const item of summary.whatClientMeant) {
    lines.push(`- "${item.phrase}" -> ${item.plainMeaning}`);
  }
  return lines.join("\n");
}
