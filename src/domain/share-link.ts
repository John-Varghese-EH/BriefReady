import { maskPii } from "./pii";
import { buildDeliverablesChecklist, type CompiledBrief } from "./verifier";

const SHARE_PREFIX = "#brief=";
const IMPORT_PREFIX = "#import=";

export interface ShareSnapshot {
  version: 1;
  projectTitle: string;
  summary: string;
  readinessScore: number;
  providerLabel: string;
  sourceText: string;
  items: CompiledBrief["items"];
  checklist?: CompiledBrief["checklist"];
  contradictions: CompiledBrief["contradictions"];
  questions: CompiledBrief["questions"];
  pillars: CompiledBrief["pillars"];
  lexicalMatches: CompiledBrief["lexicalMatches"];
  downgradedHallucinations: number;
}

/**
 * Masks sensitive client PII across every serialized field before encoding a
 * zero-server #brief= Proof Link so emails, phone numbers, and street addresses
 * are never leaked in a shared URL.
 */
export function scrubBriefForSharing(
  brief: CompiledBrief,
  allowlist?: ReadonlySet<string> | string[]
): CompiledBrief {
  const scrubbedSource = maskPii(brief.sourceText, allowlist);
  const scrubField = (value: string) => maskPii(value, allowlist).maskedText;

  return {
    ...brief,
    projectTitle: scrubField(brief.projectTitle),
    summary: scrubField(brief.summary),
    sourceText: scrubbedSource.maskedText,
    items: brief.items.map((item) => ({
      ...item,
      claim: scrubField(item.claim),
      verbatimQuote: item.verbatimQuote ? scrubField(item.verbatimQuote) : null,
      quoteSpan: null,
      riskNote: item.riskNote ? scrubField(item.riskNote) : null,
    })),
    checklist: (brief.checklist ?? buildDeliverablesChecklist(brief.items)).map(
      (chk) => ({
        ...chk,
        title: scrubField(chk.title),
        blockerNote: chk.blockerNote ? scrubField(chk.blockerNote) : null,
      })
    ),
    contradictions: brief.contradictions.map((c) => ({
      ...c,
      quoteA: scrubField(c.quoteA),
      quoteB: scrubField(c.quoteB),
    })),
    questions: brief.questions.map((q) => ({
      ...q,
      question: scrubField(q.question),
      rationale: scrubField(q.rationale),
    })),
    lexicalMatches: [],
  };
}

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 =
    typeof btoa === "function"
      ? btoa(binary)
      : Buffer.from(bytes).toString("base64");
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(encoded: string): string {
  const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(
    normalized.length + ((4 - (normalized.length % 4)) % 4),
    "="
  );
  if (typeof atob === "function") {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(padded, "base64").toString("utf8");
}

export function buildShareHash(
  brief: CompiledBrief,
  options?: { scrubPii?: boolean; allowlist?: ReadonlySet<string> | string[] }
): string {
  const safeBrief = options?.scrubPii
    ? scrubBriefForSharing(brief, options.allowlist)
    : brief;

  const snapshot: ShareSnapshot = {
    version: 1,
    projectTitle: safeBrief.projectTitle,
    summary: safeBrief.summary,
    readinessScore: safeBrief.readinessScore,
    providerLabel: safeBrief.providerLabel,
    sourceText: safeBrief.sourceText.slice(0, 6000),
    items: safeBrief.items,
    checklist: safeBrief.checklist,
    contradictions: safeBrief.contradictions,
    questions: safeBrief.questions,
    pillars: safeBrief.pillars,
    lexicalMatches: safeBrief.lexicalMatches,
    downgradedHallucinations: safeBrief.downgradedHallucinations,
  };
  return `${SHARE_PREFIX}${toBase64Url(JSON.stringify(snapshot))}`;
}

export function parseShareHash(hash: string): CompiledBrief | null {
  if (!hash || !hash.startsWith(SHARE_PREFIX)) return null;
  try {
    const raw = hash.slice(SHARE_PREFIX.length);
    if (!raw || raw.length > 64000) return null;
    const parsed = JSON.parse(fromBase64Url(raw)) as Partial<ShareSnapshot>;
    if (
      parsed.version !== 1 ||
      typeof parsed.projectTitle !== "string" ||
      typeof parsed.sourceText !== "string" ||
      !Array.isArray(parsed.items) ||
      !Array.isArray(parsed.questions) ||
      !Array.isArray(parsed.pillars)
    ) {
      return null;
    }

    return {
      projectTitle: parsed.projectTitle,
      summary:
        typeof parsed.summary === "string"
          ? parsed.summary
          : "Shared proof snapshot (zero server storage).",
      mode: "offline_deterministic",
      providerLabel:
        typeof parsed.providerLabel === "string"
          ? `${parsed.providerLabel} (Shared Link)`
          : "Shared Proof Link",
      sourceText: parsed.sourceText,
      items: parsed.items,
      checklist: Array.isArray(parsed.checklist)
        ? parsed.checklist
        : buildDeliverablesChecklist(parsed.items),
      lexicalMatches: Array.isArray(parsed.lexicalMatches)
        ? parsed.lexicalMatches
        : [],
      contradictions: Array.isArray(parsed.contradictions)
        ? parsed.contradictions
        : [],
      questions: parsed.questions,
      readinessScore:
        typeof parsed.readinessScore === "number" ? parsed.readinessScore : 0,
      pillars: parsed.pillars,
      downgradedHallucinations:
        typeof parsed.downgradedHallucinations === "number"
          ? parsed.downgradedHallucinations
          : 0,
    };
  } catch {
    return null;
  }
}

export function buildImportHash(text: string): string {
  return `${IMPORT_PREFIX}${toBase64Url(text.slice(0, 8000))}`;
}

export function parseImportHash(hash: string): string | null {
  if (!hash || !hash.startsWith(IMPORT_PREFIX)) return null;
  try {
    const raw = hash.slice(IMPORT_PREFIX.length);
    if (!raw || raw.length > 32000) return null;
    const decoded = fromBase64Url(raw).trim();
    return decoded ? decoded.slice(0, 8000) : null;
  } catch {
    return null;
  }
}
