import {
  BriefExtraction,
  ClientQuestion,
  EvidenceStatus,
  PILLAR_KEYS,
  PILLAR_META,
  PillarKey,
} from "./schemas";
import { LexicalMatch, scanAmbiguities } from "./scanner";

export interface TextSpan {
  start: number;
  end: number;
}

export interface VerifiedBriefItem {
  id: string;
  pillar: PillarKey;
  label: string;
  claim: string;
  status: EvidenceStatus;
  verbatimQuote: string | null;
  quoteSpan: TextSpan | null;
  riskNote: string | null;
  downgradedFromAi: boolean;
}

export interface ContradictionAlert {
  id: string;
  title: string;
  description: string;
  quoteA: string;
  spanA: TextSpan;
  quoteB: string;
  spanB: TextSpan;
}

export interface PillarScore {
  pillar: PillarKey;
  label: string;
  weight: number;
  earned: number;
  status: EvidenceStatus;
}

export interface CompiledBrief {
  projectTitle: string;
  summary: string;
  mode: "ai_verified" | "offline_deterministic";
  providerLabel: string;
  fallbackReason?: string;
  sourceText: string;
  items: VerifiedBriefItem[];
  lexicalMatches: LexicalMatch[];
  contradictions: ContradictionAlert[];
  questions: ClientQuestion[];
  readinessScore: number;
  pillars: PillarScore[];
  downgradedHallucinations: number;
}

function normalizeChar(ch: string): string {
  if (ch === "\u2018" || ch === "\u2019" || ch === "\u02BC") return "'";
  if (ch === "\u201C" || ch === "\u201D") return '"';
  if (ch === "\u2013" || ch === "\u2014") return "-";
  if (/\s/.test(ch)) return " ";
  return ch;
}

function normalizeWithMap(raw: string): {
  normalized: string;
  indexMap: number[];
} {
  let normalized = "";
  const indexMap: number[] = [];
  let prevWasSpace = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = normalizeChar(raw[i]);
    if (ch === " ") {
      if (!prevWasSpace && normalized.length > 0) {
        normalized += " ";
        indexMap.push(i);
      }
      prevWasSpace = true;
    } else {
      normalized += ch;
      indexMap.push(i);
      prevWasSpace = false;
    }
  }

  if (normalized.endsWith(" ")) {
    normalized = normalized.slice(0, -1);
    indexMap.pop();
  }

  return { normalized, indexMap };
}

export function findQuoteOffsets(
  sourceText: string,
  quote: string | null | undefined
): { start: number; end: number; matchedText: string } | null {
  if (!quote || !sourceText) return null;
  const trimmed = quote.trim();
  if (trimmed.length < 2) return null;

  const exactIdx = sourceText.indexOf(trimmed);
  if (exactIdx !== -1) {
    return {
      start: exactIdx,
      end: exactIdx + trimmed.length,
      matchedText: sourceText.slice(exactIdx, exactIdx + trimmed.length),
    };
  }

  const { normalized: normSource, indexMap } = normalizeWithMap(sourceText);
  const { normalized: normQuote } = normalizeWithMap(trimmed);
  if (normQuote.length < 2) return null;

  const normIdx = normSource.toLowerCase().indexOf(normQuote.toLowerCase());
  if (normIdx === -1) return null;

  const start = indexMap[normIdx];
  const lastNormPos = normIdx + normQuote.length - 1;
  const end = indexMap[lastNormPos] + 1;

  if (start === undefined || end === undefined || end <= start) return null;

  return {
    start,
    end,
    matchedText: sourceText.slice(start, end),
  };
}

interface ContradictionRule {
  id: string;
  title: string;
  description: string;
  patternA: RegExp;
  patternB: RegExp;
}

const CONTRADICTION_RULES: ContradictionRule[] = [
  {
    id: "contradiction-minimal-vs-complex",
    title: "Minimal Scope vs. Complex Architecture",
    description:
      "The message describes a small or minimal build alongside enterprise or multi-role capabilities.",
    patternA: /\b(?:1-page|one-page|single[- ]page|minimal|simple|basic|small website)\b/i,
    patternB: /\b(?:multi-vendor|marketplace|erp|full crm|real-?time tracking|role-based|native mobile apps?)\b/i,
  },
  {
    id: "contradiction-rush-vs-heavy",
    title: "Compressed Timeline vs. Multi-Module Build",
    description:
      "An urgent short-horizon deadline is paired with features that require multi-week engineering and QA.",
    patternA: /\b(?:by friday|tomorrow|this week|within 48 hours|2 days|3 days|asap|next week)\b/i,
    patternB: /\b(?:marketplace|multi-vendor|ios and android|payment gateway|admin panel|custom backend|integrations)\b/i,
  },
  {
    id: "contradiction-budget-vs-enterprise",
    title: "Constrained Budget vs. High-Effort Scope",
    description:
      "Budget constraints conflict with custom integrations or multi-platform deliverables.",
    patternA: /\b(?:tight budget|low budget|very cheap|under ₹?5,?000|under ₹?10,?000|under \$200|under \$300)\b/i,
    patternB: /\b(?:marketplace|multi-vendor|custom crm|ai chatbot|ios and android|real-?time)\b/i,
  },
];

export function detectContradictions(sourceText: string): ContradictionAlert[] {
  const alerts: ContradictionAlert[] = [];

  for (const rule of CONTRADICTION_RULES) {
    const matchA = rule.patternA.exec(sourceText);
    const matchB = rule.patternB.exec(sourceText);
    if (matchA && matchB) {
      alerts.push({
        id: rule.id,
        title: rule.title,
        description: rule.description,
        quoteA: matchA[0],
        spanA: { start: matchA.index, end: matchA.index + matchA[0].length },
        quoteB: matchB[0],
        spanB: { start: matchB.index, end: matchB.index + matchB[0].length },
      });
    }
  }

  return alerts;
}

export function computeReadinessScore(items: VerifiedBriefItem[]): {
  score: number;
  pillars: PillarScore[];
} {
  let total = 0;

  const pillars: PillarScore[] = PILLAR_KEYS.map((pillar) => {
    const meta = PILLAR_META[pillar];
    const pillarItems = items.filter((item) => item.pillar === pillar);

    if (pillarItems.length === 0) {
      return {
        pillar,
        label: meta.label,
        weight: meta.weight,
        earned: 0,
        status: "missing",
      };
    }

    let sum = 0;
    let hasConfirmed = false;
    let hasUserConfirmed = false;
    let hasUnclear = false;

    for (const item of pillarItems) {
      if (item.status === "confirmed") {
        sum += 1;
        hasConfirmed = true;
      } else if (item.status === "user_confirmed") {
        sum += 1;
        hasUserConfirmed = true;
      } else if (item.status === "unclear") {
        sum += 0.45;
        hasUnclear = true;
      }
    }

    const ratio = sum / pillarItems.length;
    const earned = Math.round(ratio * meta.weight);
    total += earned;

    let status: EvidenceStatus = "missing";
    if (ratio >= 0.99) {
      status = hasUserConfirmed && !hasConfirmed ? "user_confirmed" : "confirmed";
    } else if (hasConfirmed || hasUserConfirmed || hasUnclear) {
      status = "unclear";
    }

    return {
      pillar,
      label: meta.label,
      weight: meta.weight,
      earned,
      status,
    };
  });

  return {
    score: Math.min(100, Math.max(0, total)),
    pillars,
  };
}

const DEFAULT_PILLAR_QUESTIONS: Record<
  PillarKey,
  { priority: "P0" | "P1"; question: string; rationale: string }
> = {
  deliverables: {
    priority: "P0",
    question:
      "Which exact deliverables, pages, or screens are included in this initial phase?",
    rationale: "Defines concrete scope boundaries before estimating effort.",
  },
  features: {
    priority: "P0",
    question:
      "What specific user actions or third-party integrations are required at launch?",
    rationale: "Prevents hidden engineering complexity during implementation.",
  },
  content_ownership: {
    priority: "P1",
    question:
      "Will your team provide final copy, brand assets, photography, and domain/hosting access before kickoff?",
    rationale: "Clarifies asset readiness and prevents timeline stalls.",
  },
  exact_deadline: {
    priority: "P0",
    question:
      "What is the target calendar launch date, and are there fixed external milestones driving it?",
    rationale: "Replaces relative urgency with a verifiable delivery schedule.",
  },
  constraints: {
    priority: "P0",
    question:
      "What budget range and technical or compliance constraints should we design within?",
    rationale: "Aligns architecture choices with commercial limits.",
  },
  definition_of_done: {
    priority: "P1",
    question:
      "How many revision rounds and which acceptance criteria will confirm final sign-off?",
    rationale: "Establishes clear handover and completion criteria.",
  },
};

const DEFAULT_PILLAR_LABELS: Record<PillarKey, string> = {
  deliverables: "Primary Deliverables",
  features: "Core Functional Scope",
  content_ownership: "Content & Asset Ownership",
  exact_deadline: "Target Launch Date",
  constraints: "Budget & Technical Constraints",
  definition_of_done: "Acceptance & Revision Policy",
};

export function verifyAndCompileBrief(params: {
  sourceText: string;
  extraction: BriefExtraction;
  lexicalMatches?: LexicalMatch[];
  mode?: "ai_verified" | "offline_deterministic";
  providerLabel?: string;
  fallbackReason?: string;
}): CompiledBrief {
  const {
    sourceText,
    extraction,
    lexicalMatches = scanAmbiguities(sourceText),
    mode = "ai_verified",
    providerLabel = "Gemini 3.5 Flash-Lite",
    fallbackReason,
  } = params;

  let downgradedHallucinations = 0;

  const verifiedItems: VerifiedBriefItem[] = extraction.items.map(
    (item, idx) => {
      if (item.status === "missing") {
        return {
          id: item.id || `item-${idx}`,
          pillar: item.pillar,
          label: item.label,
          claim: "To be confirmed",
          status: "missing",
          verbatimQuote: null,
          quoteSpan: null,
          riskNote:
            item.riskNote ||
            "Not specified in the client message. Confirm before quoting.",
          downgradedFromAi: false,
        };
      }

      const matched = findQuoteOffsets(sourceText, item.verbatimQuote);
      if (!matched) {
        downgradedHallucinations += 1;
        return {
          id: item.id || `item-${idx}`,
          pillar: item.pillar,
          label: item.label,
          claim: "To be confirmed",
          status: "missing",
          verbatimQuote: null,
          quoteSpan: null,
          riskNote:
            "Unverified claim removed by Stage 3 verifier (no verbatim receipt in source text).",
          downgradedFromAi: true,
        };
      }

      return {
        id: item.id || `item-${idx}`,
        pillar: item.pillar,
        label: item.label,
        claim: item.claim,
        status: item.status,
        verbatimQuote: matched.matchedText,
        quoteSpan: { start: matched.start, end: matched.end },
        riskNote: item.riskNote,
        downgradedFromAi: false,
      };
    }
  );

  // Guarantee all 6 pillars are represented
  for (const pillar of PILLAR_KEYS) {
    if (!verifiedItems.some((item) => item.pillar === pillar)) {
      verifiedItems.push({
        id: `missing-${pillar}`,
        pillar,
        label: DEFAULT_PILLAR_LABELS[pillar],
        claim: "To be confirmed",
        status: "missing",
        verbatimQuote: null,
        quoteSpan: null,
        riskNote: "Not mentioned in the client message.",
        downgradedFromAi: false,
      });
    }
  }

  const contradictions = detectContradictions(sourceText);
  const { score, pillars } = computeReadinessScore(verifiedItems);

  const questions: ClientQuestion[] = [...extraction.questions];
  for (const item of verifiedItems) {
    if (questions.length >= 7) break;
    if (
      (item.status === "missing" || item.status === "unclear") &&
      !questions.some((q) => q.pillar === item.pillar)
    ) {
      const fallbackQ = DEFAULT_PILLAR_QUESTIONS[item.pillar];
      questions.push({
        id: `q-${item.pillar}`,
        priority: fallbackQ.priority,
        pillar: item.pillar,
        question: fallbackQ.question,
        rationale: fallbackQ.rationale,
      });
    }
  }

  return {
    projectTitle: extraction.projectTitle || "Untitled Client Brief",
    summary:
      extraction.summary ||
      "Evidence-verified scope summary compiled from the client message.",
    mode,
    providerLabel,
    fallbackReason,
    sourceText,
    items: verifiedItems,
    lexicalMatches,
    contradictions,
    questions: questions.slice(0, 7),
    readinessScore: score,
    pillars,
    downgradedHallucinations,
  };
}

export function buildOfflineDeterministicBrief(
  sourceText: string,
  fallbackReason?: string,
  customRiskTerms: string[] = []
): CompiledBrief {
  const lexicalMatches = scanAmbiguities(sourceText, customRiskTerms);
  const items: VerifiedBriefItem[] = [];

  // 1. Deliverables (artifact, platform, page count)
  const deliverableMatch =
    /\b(?:\d+-page\s+)?(?:website|web app|mobile app|android app|ios app|landing page|e-?commerce store|marketplace|dashboard|portal|redesign|site)\b/i.exec(
      sourceText
    );
  const platformMatch = /\b(?:ios and android|android and ios|web and mobile|ios|android)\b/i.exec(
    sourceText
  );
  if (deliverableMatch) {
    const quote = deliverableMatch[0];
    const isSpecific = /\d+-page/i.test(quote) || Boolean(platformMatch);
    items.push({
      id: "det-deliverables",
      pillar: "deliverables",
      label: "Primary Deliverable",
      claim: platformMatch
        ? `Deliver ${quote.toLowerCase()} targeting ${platformMatch[0]} (page/screen count unconfirmed).`
        : `Client requested a ${quote.toLowerCase()} (exact page and screen scope unconfirmed).`,
      status: isSpecific && !lexicalMatches.some((m) => m.category === "elastic_scope")
        ? "confirmed"
        : "unclear",
      verbatimQuote: quote,
      quoteSpan: {
        start: deliverableMatch.index,
        end: deliverableMatch.index + quote.length,
      },
      riskNote:
        "Deliverable type is stated, but exact page count, user roles, and edge states are not locked.",
      downgradedFromAi: false,
    });
  }

  // 2. Features & Integrations (keep both distinct capabilities and named third-party tools)
  const seenTerms = new Set<string>();
  const featureMatches = lexicalMatches.filter((m) => {
    if (m.category !== "hidden_complexity") return false;
    const key = m.term.toLowerCase();
    if (seenTerms.has(key)) return false;
    seenTerms.add(key);
    return true;
  });
  const integrationMatches = Array.from(
    sourceText.matchAll(
      /\b(?:razorpay|stripe|paypal|whatsapp|figma|erp|crm|shopify|wordpress|firebase|supabase|google maps|twilio|slack|zapier|hubspot|mailchimp)\b/gi
    )
  );
  const uniqueIntegrations: Array<{ name: string; index: number }> = [];
  const seenIntegrations = new Set<string>();
  for (const m of integrationMatches) {
    const key = m[0].toLowerCase();
    if (!seenIntegrations.has(key) && m.index !== undefined) {
      seenIntegrations.add(key);
      uniqueIntegrations.push({ name: m[0], index: m.index });
    }
  }

  if (featureMatches.length > 0) {
    const first = featureMatches[0];
    const extraTerms = featureMatches
      .slice(1, 5)
      .map((m) => m.term)
      .join(", ");
    items.push({
      id: "det-features",
      pillar: "features",
      label: "Functional Capabilities",
      claim: extraTerms
        ? `Requests "${first.term}" alongside ${extraTerms} without technical acceptance specs.`
        : `Mentions "${first.term}" without technical specifications.`,
      status: "unclear",
      verbatimQuote: first.term,
      quoteSpan: { start: first.start, end: first.end },
      riskNote: first.riskReason,
      downgradedFromAi: false,
    });
  }

  if (uniqueIntegrations.length > 0) {
    const primary = uniqueIntegrations[0];
    const allNames = uniqueIntegrations.map((i) => i.name).join(", ");
    items.push({
      id: "det-features-int",
      pillar: "features",
      label: "Third-Party Integrations",
      claim:
        uniqueIntegrations.length > 1
          ? `References integrations: ${allNames} (API keys, webhooks, and sandbox scope unconfirmed).`
          : `Mentions ${primary.name} integration (API scope and account ownership unconfirmed).`,
      status: "unclear",
      verbatimQuote: primary.name,
      quoteSpan: {
        start: primary.index,
        end: primary.index + primary.name.length,
      },
      riskNote:
        "Third-party tools named without confirming sandbox credentials, billing account owner, or webhook error handling.",
      downgradedFromAi: false,
    });
  }

  // 3. Content & Asset Ownership
  const ownershipPhraseMatch =
    /\b(?:you handle [^.!?\n]+|we have (?:a |an )?(?:figma|assets?|design|brand) [^.!?\n]+|can share logos[^.!?\n]*|client provides [^.!?\n]+)\b/i.exec(
      sourceText
    );
  const ownershipLex = lexicalMatches.find((m) => m.category === "ownership");
  if (ownershipPhraseMatch) {
    const isClientProvided = /figma|assets?|design|brand|logos|client provides/i.test(
      ownershipPhraseMatch[0]
    );
    items.push({
      id: "det-ownership",
      pillar: "content_ownership",
      label: "Content & Asset Ownership",
      claim: isClientProvided
        ? `Client references existing assets: "${ownershipPhraseMatch[0]}".`
        : `Client defers asset responsibility: "${ownershipPhraseMatch[0]}".`,
      status: isClientProvided ? "confirmed" : "unclear",
      verbatimQuote: ownershipPhraseMatch[0],
      quoteSpan: {
        start: ownershipPhraseMatch.index,
        end: ownershipPhraseMatch.index + ownershipPhraseMatch[0].length,
      },
      riskNote: isClientProvided
        ? null
        : "Copywriting and photography responsibility is pushed onto the studio without an explicit line item.",
      downgradedFromAi: false,
    });
  } else if (ownershipLex) {
    items.push({
      id: "det-ownership",
      pillar: "content_ownership",
      label: "Content & Asset Ownership",
      claim: `Unclear ownership phrasing: "${ownershipLex.term}".`,
      status: "unclear",
      verbatimQuote: ownershipLex.term,
      quoteSpan: { start: ownershipLex.start, end: ownershipLex.end },
      riskNote: ownershipLex.riskReason,
      downgradedFromAi: false,
    });
  }

  // 4. Constraints (Budget: prefix/suffix currencies, ranges, shorthand k/lakh/crore, rates, and contextual budgets)
  const UNIT = "(?:k|K|lakh|lakhs|lac|lacs|cr|crore|crores|thousand|million|m)";
  const CUR_PREFIX = "(?:₹|\\$|€|£|rs\\.?|inr|usd|eur|gbp)";
  const CUR_SUFFIX =
    "(?:rupees|rupee|rs\\.?|inr|dollars|dollar|usd|euros|euro|eur|pounds|pound|gbp|\\/-)";
  const NUM = "\\d[\\d,]*(?:\\.\\d+)?";
  const RATE = "(?:\\s?(?:\\/\\s*(?:hr|hour|mo|month|wk|week|project)|per\\s+(?:hour|month|week)))?";

  const budgetPatterns = [
    // Ranges with currency/unit (e.g. "25k to 40k", "₹25,000 - ₹50,000", "2-3 lakhs", "$1,000-$2,500")
    new RegExp(
      `(?:${CUR_PREFIX}\\s?)?${NUM}\\s?${UNIT}?\\s*(?:-|to)\\s*(?:${CUR_PREFIX}\\s?)?${NUM}\\s?(?:${UNIT}\\s*)?(?:${CUR_SUFFIX})?${RATE}`,
      "i"
    ),
    // Prefix currency (e.g. "₹45,000", "Rs. 25,000", "$1.5k/month", "INR 2 lakhs")
    new RegExp(`${CUR_PREFIX}\\s?${NUM}(?:\\s?${UNIT})?${RATE}`, "i"),
    // Suffix currency or shorthand unit (e.g. "25000 rupees", "25k rs", "2 lakhs", "45,000/-", "50k")
    new RegExp(`\\b${NUM}\\s?(?:${UNIT}\\s*)?${CUR_SUFFIX}${RATE}`, "i"),
    new RegExp(`\\b${NUM}\\s?(?:lakh|lakhs|lac|lacs|cr|crore|crores|thousand)\\b${RATE}`, "i"),
    // Contextual bare budget (e.g. "budget is 25000", "budget: 50k", "max budget 30,000")
    new RegExp(
      `\\b(?:budget|price|cost|spend|cap)(?:\\s+(?:is|around|roughly|approx(?:imately)?|of|under|max|up to))?\\s*[:=]?\\s*${NUM}(?:\\s?${UNIT})?${RATE}`,
      "i"
    ),
  ];

  // Ensure the range regex only matches when a currency or unit is actually present
  const rangeHasCurrencyOrUnit = (s: string) =>
    new RegExp(`${CUR_PREFIX}|${CUR_SUFFIX}|\\b${UNIT}\\b`, "i").test(s);

  let budgetMatch: RegExpExecArray | null = null;
  for (let i = 0; i < budgetPatterns.length; i++) {
    const m = budgetPatterns[i].exec(sourceText);
    if (m) {
      if (i === 0 && !rangeHasCurrencyOrUnit(m[0])) continue;
      budgetMatch = m;
      break;
    }
  }

  if (budgetMatch) {
    const rawBudget = budgetMatch[0].trim();
    const prefixStart = Math.max(0, budgetMatch.index - 20);
    const prefix = sourceText.slice(prefixStart, budgetMatch.index);
    const isApprox =
      /\b(?:around|roughly|approx(?:imately)?|maybe|about|up to|under|max)\s*$/i.test(
        prefix
      ) || /\b(?:to|-)\b/i.test(rawBudget);
    items.push({
      id: "det-constraints",
      pillar: "constraints",
      label: "Stated Budget",
      claim: `Budget reference: ${rawBudget}`,
      status: isApprox ? "unclear" : "confirmed",
      verbatimQuote: rawBudget,
      quoteSpan: {
        start: budgetMatch.index,
        end: budgetMatch.index + budgetMatch[0].length,
      },
      riskNote: isApprox
        ? "Budget is stated as an approximate figure or range without confirming tax, hosting, or hard cap."
        : null,
      downgradedFromAi: false,
    });
  }

  // 5. Exact Deadline & Relative Urgency (flag conflicting urgency even if a date is given)
  const exactDateMatch =
    /\b(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{4})?|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2})\b/i.exec(
      sourceText
    );
  const urgencyMatch = lexicalMatches.find((m) => m.category === "urgency");
  if (exactDateMatch) {
    items.push({
      id: "det-deadline",
      pillar: "exact_deadline",
      label: "Target Calendar Date",
      claim: `Target date mentioned: ${exactDateMatch[0]}`,
      status: "confirmed",
      verbatimQuote: exactDateMatch[0],
      quoteSpan: {
        start: exactDateMatch.index,
        end: exactDateMatch.index + exactDateMatch[0].length,
      },
      riskNote: null,
      downgradedFromAi: false,
    });
  } else if (urgencyMatch) {
    items.push({
      id: "det-deadline-vague",
      pillar: "exact_deadline",
      label: "Target Launch Date",
      claim: `Relative timeline: "${urgencyMatch.term}" (no calendar date).`,
      status: "unclear",
      verbatimQuote: urgencyMatch.term,
      quoteSpan: { start: urgencyMatch.start, end: urgencyMatch.end },
      riskNote: urgencyMatch.riskReason,
      downgradedFromAi: false,
    });
  }

  // 6. Definition of Done (revisions / QA / sign-off / maintenance)
  const dodMatch =
    /\b(?:\d+\s+revisions?|revision rounds?|pass qa|sign-?off|acceptance|warranty|post-launch support|maintenance)\b/i.exec(
      sourceText
    );
  if (dodMatch) {
    items.push({
      id: "det-dod",
      pillar: "definition_of_done",
      label: "Acceptance & Revision Policy",
      claim: `Sign-off condition stated: "${dodMatch[0]}".`,
      status: "confirmed",
      verbatimQuote: dodMatch[0],
      quoteSpan: {
        start: dodMatch.index,
        end: dodMatch.index + dodMatch[0].length,
      },
      riskNote: null,
      downgradedFromAi: false,
    });
  }

  // Smarter title derived from company/domain context or primary deliverable
  const companyMatch =
    /\b(?:company is called|brand is|project is called|called)\s+([a-z0-9 &]{3,36}?)(?:\s+(?:we|and|that|,|\.|$))/i.exec(
      sourceText
    );
  const cleanCompany = companyMatch?.[1]?.trim();
  const baseDeliverable = deliverableMatch
    ? deliverableMatch[0].replace(/\b\w/g, (c) => c.toUpperCase())
    : "Scope Audit";
  const projectTitle = cleanCompany
    ? `${cleanCompany.replace(/\b\w/g, (c) => c.toUpperCase())} ${baseDeliverable} Brief`
    : deliverableMatch
      ? `${baseDeliverable} Brief`
      : "Client Scope Audit";

  // Context-aware questions referencing extracted verbatim receipts
  const tailoredQuestions = PILLAR_KEYS.map((pillar) => {
    const base = DEFAULT_PILLAR_QUESTIONS[pillar];
    if (pillar === "features" && uniqueIntegrations.length > 0) {
      const names = uniqueIntegrations.map((i) => i.name).join(" and ");
      return {
        id: `q-${pillar}`,
        pillar,
        priority: "P0" as const,
        question: `For ${names}, will you provide sandbox/live API credentials and cover any third-party transaction or messaging fees?`,
        rationale: `Named integration (${names}) lacks account ownership and scope boundaries.`,
      };
    }
    if (pillar === "exact_deadline" && exactDateMatch && urgencyMatch) {
      return {
        id: `q-${pillar}`,
        pillar,
        priority: "P0" as const,
        question: `You mentioned both "${urgencyMatch.term}" and "${exactDateMatch[0]}". Which single calendar date is the hard launch deadline, and is it dependent on asset delivery?`,
        rationale: "Multiple timeline phrases appear in the message.",
      };
    }
    if (pillar === "constraints" && budgetMatch) {
      return {
        id: `q-${pillar}`,
        pillar,
        priority: "P0" as const,
        question: `Does your stated budget of "${budgetMatch[0].trim()}" include taxes, hosting/domain costs, and third-party API fees?`,
        rationale: "Stated budget needs clear inclusions and cap confirmation before quoting.",
      };
    }
    return {
      id: `q-${pillar}`,
      pillar,
      ...base,
    };
  });

  const confirmedCount = items.filter((i) => i.status === "confirmed").length;
  const unclearCount = items.filter((i) => i.status === "unclear").length;
  const summary = `Parsed ${items.length} grounded scope items (${confirmedCount} confirmed, ${unclearCount} unclear) and flagged ${lexicalMatches.length} risk phrases across 6 pillars.`;

  const extraction: BriefExtraction = {
    projectTitle,
    summary,
    items: items.map((item) => ({
      id: item.id,
      pillar: item.pillar,
      label: item.label,
      claim: item.claim,
      status: item.status === "user_confirmed" ? "confirmed" : item.status,
      verbatimQuote: item.verbatimQuote,
      riskNote: item.riskNote,
    })),
    questions: tailoredQuestions,
  };

  return verifyAndCompileBrief({
    sourceText,
    extraction,
    lexicalMatches,
    mode: "offline_deterministic",
    providerLabel: "Deterministic Engine",
    fallbackReason,
  });
}

export function applyManualOverride(
  brief: CompiledBrief,
  itemId: string,
  newClaim: string
): CompiledBrief {
  const trimmed = newClaim.trim();
  const updatedItems: VerifiedBriefItem[] = brief.items.map((item) => {
    if (item.id !== itemId) return item;
    if (!trimmed || trimmed.toLowerCase() === "to be confirmed") {
      return {
        ...item,
        claim: "To be confirmed",
        status: "missing",
        quoteSpan: null,
        verbatimQuote: null,
      };
    }
    return {
      ...item,
      claim: trimmed,
      status: "user_confirmed",
      riskNote: "Confirmed manually by user override.",
    };
  });

  const { score, pillars } = computeReadinessScore(updatedItems);

  return {
    ...brief,
    items: updatedItems,
    readinessScore: score,
    pillars,
  };
}
