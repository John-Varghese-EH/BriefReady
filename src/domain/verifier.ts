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

  // 2. Features & Integrations (collect up to 2 distinct capabilities)
  const featureMatches = lexicalMatches.filter(
    (m) => m.category === "hidden_complexity"
  );
  const integrationMatch =
    /\b(?:razorpay|stripe|whatsapp|figma|erp|crm|shopify|wordpress)\b/i.exec(
      sourceText
    );

  if (featureMatches.length > 0) {
    const first = featureMatches[0];
    const extraTerms = featureMatches
      .slice(1, 4)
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
  } else if (integrationMatch) {
    items.push({
      id: "det-features-int",
      pillar: "features",
      label: "Referenced Integration",
      claim: `Mentions ${integrationMatch[0]} integration (API scope unconfirmed).`,
      status: "unclear",
      verbatimQuote: integrationMatch[0],
      quoteSpan: {
        start: integrationMatch.index,
        end: integrationMatch.index + integrationMatch[0].length,
      },
      riskNote: "Third-party tool named without sandbox credentials or flow rules.",
      downgradedFromAi: false,
    });
  }

  // 3. Content & Asset Ownership
  const ownershipPhraseMatch =
    /\b(?:you handle [^.!?\n]+|we have a figma [^.!?\n]+|can share logos[^.!?\n]*|client provides [^.!?\n]+)\b/i.exec(
      sourceText
    );
  const ownershipLex = lexicalMatches.find((m) => m.category === "ownership");
  if (ownershipPhraseMatch) {
    const isClientProvided = /figma|logos|client provides/i.test(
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

  // 4. Constraints (Budget)
  const budgetMatch = /(?:₹|\$|€|INR|USD)\s?[\d,]+(?:\s?(?:k|K|lakh|lakhs))?/i.exec(
    sourceText
  );
  if (budgetMatch) {
    items.push({
      id: "det-constraints",
      pillar: "constraints",
      label: "Stated Budget",
      claim: `Budget reference: ${budgetMatch[0]}`,
      status: "confirmed",
      verbatimQuote: budgetMatch[0],
      quoteSpan: {
        start: budgetMatch.index,
        end: budgetMatch.index + budgetMatch[0].length,
      },
      riskNote: null,
      downgradedFromAi: false,
    });
  }

  // 5. Exact Deadline
  const exactDateMatch =
    /\b(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{4})?|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2})\b/i.exec(
      sourceText
    );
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
  } else {
    const urgencyMatch = lexicalMatches.find((m) => m.category === "urgency");
    if (urgencyMatch) {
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
  }

  // 6. Definition of Done (revisions / QA / sign-off)
  const dodMatch = /\b(?:\d+\s+revisions?|revision rounds?|pass qa|sign-?off|acceptance)\b/i.exec(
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

  const extraction: BriefExtraction = {
    projectTitle: deliverableMatch
      ? `${deliverableMatch[0].replace(/\b\w/g, (c) => c.toUpperCase())} Brief`
      : "Client Scope Audit",
    summary:
      "Quote-grounded scope audit completed. Unconfirmed fields remain locked as To be confirmed.",
    items: items.map((item) => ({
      id: item.id,
      pillar: item.pillar,
      label: item.label,
      claim: item.claim,
      status: item.status === "user_confirmed" ? "confirmed" : item.status,
      verbatimQuote: item.verbatimQuote,
      riskNote: item.riskNote,
    })),
    questions: PILLAR_KEYS.map((pillar) => ({
      id: `q-${pillar}`,
      pillar,
      ...DEFAULT_PILLAR_QUESTIONS[pillar],
    })),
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
