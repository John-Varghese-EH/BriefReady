import { maskPii, remapSpanToMasked } from "./pii";
import {
  PILLAR_KEYS,
  type ClientQuestion,
  type EvidenceStatus,
  type PillarKey,
} from "./schemas";
import {
  buildDeliverablesChecklist,
  type CompiledBrief,
  type ContradictionAlert,
  type DeliverableChecklistItem,
  type PillarScore,
  type TextSpan,
  type VerifiedBriefItem,
} from "./verifier";

const SHARE_PREFIX = "#brief=";
const IMPORT_PREFIX = "#import=";
const MAX_SHARED_SOURCE_LEN = 6000;
const VALID_PILLAR_SET = new Set<string>(PILLAR_KEYS);
const VALID_EVIDENCE_STATUS = new Set<string>([
  "confirmed",
  "unclear",
  "missing",
  "user_confirmed",
]);
const VALID_CHECKLIST_STATUS = new Set<string>(["confirmed", "blocked", "done"]);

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

function isValidTextSpan(span: unknown, maxLen: number): span is TextSpan {
  if (!span || typeof span !== "object") return false;
  const rec = span as Record<string, unknown>;
  return (
    typeof rec.start === "number" &&
    typeof rec.end === "number" &&
    Number.isInteger(rec.start) &&
    Number.isInteger(rec.end) &&
    rec.start >= 0 &&
    rec.end >= rec.start &&
    rec.end <= maxLen
  );
}

function validateSharedItems(
  rawItems: unknown,
  sourceLen: number
): VerifiedBriefItem[] | null {
  if (!Array.isArray(rawItems)) return null;
  const result: VerifiedBriefItem[] = [];
  for (const entry of rawItems) {
    if (!entry || typeof entry !== "object") return null;
    const rec = entry as Record<string, unknown>;
    if (
      typeof rec.id !== "string" ||
      !rec.id.trim() ||
      typeof rec.pillar !== "string" ||
      !VALID_PILLAR_SET.has(rec.pillar) ||
      typeof rec.label !== "string" ||
      typeof rec.claim !== "string" ||
      typeof rec.status !== "string" ||
      !VALID_EVIDENCE_STATUS.has(rec.status)
    ) {
      return null;
    }

    const quoteSpan =
      rec.quoteSpan === null || rec.quoteSpan === undefined
        ? null
        : isValidTextSpan(rec.quoteSpan, sourceLen) &&
            rec.quoteSpan.end > rec.quoteSpan.start
          ? { start: rec.quoteSpan.start, end: rec.quoteSpan.end }
          : null;

    result.push({
      id: rec.id,
      pillar: rec.pillar as PillarKey,
      label: rec.label,
      claim: rec.claim,
      status: rec.status as EvidenceStatus,
      verbatimQuote:
        typeof rec.verbatimQuote === "string" ? rec.verbatimQuote : null,
      quoteSpan,
      riskNote: typeof rec.riskNote === "string" ? rec.riskNote : null,
      downgradedFromAi: Boolean(rec.downgradedFromAi),
    });
  }
  return result;
}

function validateSharedQuestions(rawQuestions: unknown): ClientQuestion[] | null {
  if (!Array.isArray(rawQuestions)) return null;
  const result: ClientQuestion[] = [];
  for (const entry of rawQuestions) {
    if (!entry || typeof entry !== "object") return null;
    const rec = entry as Record<string, unknown>;
    if (
      typeof rec.id !== "string" ||
      !rec.id.trim() ||
      (rec.priority !== "P0" && rec.priority !== "P1") ||
      typeof rec.pillar !== "string" ||
      !VALID_PILLAR_SET.has(rec.pillar) ||
      typeof rec.question !== "string" ||
      typeof rec.rationale !== "string"
    ) {
      return null;
    }
    result.push({
      id: rec.id,
      priority: rec.priority,
      pillar: rec.pillar as PillarKey,
      question: rec.question,
      rationale: rec.rationale,
    });
  }
  return result;
}

function validateSharedPillars(rawPillars: unknown): PillarScore[] | null {
  if (!Array.isArray(rawPillars)) return null;
  const result: PillarScore[] = [];
  for (const entry of rawPillars) {
    if (!entry || typeof entry !== "object") return null;
    const rec = entry as Record<string, unknown>;
    if (
      typeof rec.pillar !== "string" ||
      !VALID_PILLAR_SET.has(rec.pillar) ||
      typeof rec.label !== "string" ||
      typeof rec.weight !== "number" ||
      !Number.isFinite(rec.weight) ||
      typeof rec.earned !== "number" ||
      !Number.isFinite(rec.earned) ||
      typeof rec.status !== "string" ||
      !VALID_EVIDENCE_STATUS.has(rec.status)
    ) {
      return null;
    }
    result.push({
      pillar: rec.pillar as PillarKey,
      label: rec.label,
      weight: rec.weight,
      earned: rec.earned,
      status: rec.status as EvidenceStatus,
    });
  }
  return result;
}

function validateSharedContradictions(
  rawContradictions: unknown,
  sourceLen: number
): ContradictionAlert[] {
  if (!Array.isArray(rawContradictions)) return [];
  const result: ContradictionAlert[] = [];
  for (const entry of rawContradictions) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    if (
      typeof rec.id !== "string" ||
      !rec.id.trim() ||
      typeof rec.title !== "string" ||
      typeof rec.description !== "string" ||
      typeof rec.quoteA !== "string" ||
      typeof rec.quoteB !== "string"
    ) {
      continue;
    }
    const spanA = isValidTextSpan(rec.spanA, sourceLen)
      ? { start: rec.spanA.start, end: rec.spanA.end }
      : { start: 0, end: 0 };
    const spanB = isValidTextSpan(rec.spanB, sourceLen)
      ? { start: rec.spanB.start, end: rec.spanB.end }
      : { start: 0, end: 0 };
    result.push({
      id: rec.id,
      title: rec.title,
      description: rec.description,
      quoteA: rec.quoteA,
      spanA,
      quoteB: rec.quoteB,
      spanB,
    });
  }
  return result;
}

function sanitizeChecklistEntries(
  rawChecklist: unknown,
  validatedItems: VerifiedBriefItem[]
): DeliverableChecklistItem[] {
  if (!Array.isArray(rawChecklist)) {
    return buildDeliverablesChecklist(validatedItems);
  }

  const itemsById = new Map(validatedItems.map((item) => [item.id, item]));
  const valid: DeliverableChecklistItem[] = [];

  for (const entry of rawChecklist) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    if (
      typeof rec.id !== "string" ||
      !rec.id.trim() ||
      typeof rec.title !== "string" ||
      !rec.title.trim() ||
      typeof rec.pillar !== "string" ||
      !VALID_PILLAR_SET.has(rec.pillar) ||
      typeof rec.status !== "string" ||
      !VALID_CHECKLIST_STATUS.has(rec.status)
    ) {
      continue;
    }

    const sourceItemId =
      typeof rec.sourceItemId === "string" && rec.sourceItemId.trim()
        ? rec.sourceItemId
        : null;
    let status = rec.status as DeliverableChecklistItem["status"];

    // Never allow a linked checklist item to appear completed or confirmed if its source requirement is missing or unresolved
    if (sourceItemId) {
      const linked = itemsById.get(sourceItemId);
      const isSourceResolved =
        Boolean(linked) &&
        (linked!.status === "confirmed" || linked!.status === "user_confirmed");
      if (!isSourceResolved) {
        status = "blocked";
      }
    }

    valid.push({
      id: rec.id,
      pillar: rec.pillar as PillarKey,
      title: rec.title,
      status,
      blockerNote: typeof rec.blockerNote === "string" ? rec.blockerNote : null,
      sourceItemId,
      isCustom: typeof rec.isCustom === "boolean" ? rec.isCustom : false,
      // Preserve undefined for legacy snapshots so applyManualOverride can detect legacy edited titles
      isTitleEdited:
        typeof rec.isTitleEdited === "boolean" ? rec.isTitleEdited : undefined,
    });
  }

  return valid.length > 0 ? valid : buildDeliverablesChecklist(validatedItems);
}

/**
 * Masks sensitive client PII across every serialized field AND anonymizes
 * identifiers before encoding a zero-server #brief= Proof Link so emails,
 * phone numbers, and street addresses are never leaked in a shared URL.
 */
export function scrubBriefForSharing(
  brief: CompiledBrief,
  allowlist?: ReadonlySet<string> | string[]
): CompiledBrief {
  const scrubbedSource = maskPii(brief.sourceText, allowlist);
  const sharedSourceText = scrubbedSource.maskedText.slice(
    0,
    MAX_SHARED_SOURCE_LEN
  );
  const scrubField = (value: string) => maskPii(value, allowlist).maskedText;

  // Anonymize item IDs so PII embedded in model-generated IDs cannot leak
  const itemIdMap = new Map<string, string>();
  const scrubbedItems: VerifiedBriefItem[] = brief.items.map((item, idx) => {
    const safeId = `shared-item-${idx + 1}`;
    itemIdMap.set(item.id, safeId);
    return {
      ...item,
      id: safeId,
      label: scrubField(item.label),
      claim: scrubField(item.claim),
      verbatimQuote: item.verbatimQuote ? scrubField(item.verbatimQuote) : null,
      quoteSpan: null,
      riskNote: item.riskNote ? scrubField(item.riskNote) : null,
    };
  });

  const baseChecklist =
    brief.checklist ?? buildDeliverablesChecklist(brief.items);
  const scrubbedChecklist: DeliverableChecklistItem[] = baseChecklist.map(
    (chk, idx) => ({
      ...chk,
      id: chk.isCustom ? `shared-chk-custom-${idx + 1}` : `shared-chk-${idx + 1}`,
      sourceItemId: chk.sourceItemId
        ? itemIdMap.get(chk.sourceItemId) ?? null
        : null,
      title: scrubField(chk.title),
      blockerNote: chk.blockerNote ? scrubField(chk.blockerNote) : null,
    })
  );

  // Map original contradiction spans directly through source-masking offsets to
  // disambiguate repeated phrases and keep token numbering consistent with sharedSourceText
  const scrubbedContradictions: ContradictionAlert[] = brief.contradictions.map(
    (c, idx) => {
      const mappedA =
        c.spanA.end > c.spanA.start
          ? remapSpanToMasked(
              c.spanA.start,
              c.spanA.end,
              scrubbedSource.replacements
            )
          : { start: 0, end: 0 };
      const mappedB =
        c.spanB.end > c.spanB.start
          ? remapSpanToMasked(
              c.spanB.start,
              c.spanB.end,
              scrubbedSource.replacements
            )
          : { start: 0, end: 0 };

      const validA =
        mappedA.end > mappedA.start && mappedA.end <= sharedSourceText.length;
      const validB =
        mappedB.end > mappedB.start && mappedB.end <= sharedSourceText.length;

      return {
        id: `shared-contra-${idx + 1}`,
        title: scrubField(c.title),
        description: scrubField(c.description),
        quoteA: validA
          ? sharedSourceText.slice(mappedA.start, mappedA.end)
          : scrubField(c.quoteA),
        spanA: validA ? mappedA : { start: 0, end: 0 },
        quoteB: validB
          ? sharedSourceText.slice(mappedB.start, mappedB.end)
          : scrubField(c.quoteB),
        spanB: validB ? mappedB : { start: 0, end: 0 },
      };
    }
  );

  const scrubbedQuestions: ClientQuestion[] = brief.questions.map((q, idx) => {
    const prefix = q.id.startsWith("q-contradiction-")
      ? "q-contradiction-shared-"
      : q.id.startsWith("q-custom-")
        ? "q-custom-shared-"
        : "q-shared-";
    return {
      ...q,
      id: `${prefix}${idx + 1}`,
      question: scrubField(q.question),
      rationale: scrubField(q.rationale),
    };
  });

  return {
    ...brief,
    projectTitle: scrubField(brief.projectTitle),
    summary: scrubField(brief.summary),
    sourceText: sharedSourceText,
    items: scrubbedItems,
    checklist: scrubbedChecklist,
    contradictions: scrubbedContradictions,
    questions: scrubbedQuestions,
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

  const truncatedSource = safeBrief.sourceText.slice(0, MAX_SHARED_SOURCE_LEN);
  const clampedContradictions: ContradictionAlert[] =
    safeBrief.contradictions.map((c) => ({
      ...c,
      spanA:
        c.spanA.end > c.spanA.start && c.spanA.end <= truncatedSource.length
          ? c.spanA
          : { start: 0, end: 0 },
      spanB:
        c.spanB.end > c.spanB.start && c.spanB.end <= truncatedSource.length
          ? c.spanB
          : { start: 0, end: 0 },
    }));

  const snapshot: ShareSnapshot = {
    version: 1,
    projectTitle: safeBrief.projectTitle,
    summary: safeBrief.summary,
    readinessScore: safeBrief.readinessScore,
    providerLabel: safeBrief.providerLabel,
    sourceText: truncatedSource,
    items: safeBrief.items.map((item) => ({
      ...item,
      quoteSpan:
        item.quoteSpan &&
        item.quoteSpan.end > item.quoteSpan.start &&
        item.quoteSpan.end <= truncatedSource.length
          ? item.quoteSpan
          : null,
    })),
    checklist: safeBrief.checklist,
    contradictions: clampedContradictions,
    questions: safeBrief.questions,
    pillars: safeBrief.pillars,
    lexicalMatches: safeBrief.lexicalMatches.filter(
      (m) => m.end > m.start && m.end <= truncatedSource.length
    ),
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
      typeof parsed.sourceText !== "string"
    ) {
      return null;
    }

    const validatedItems = validateSharedItems(
      parsed.items,
      parsed.sourceText.length
    );
    const validatedQuestions = validateSharedQuestions(parsed.questions);
    const validatedPillars = validateSharedPillars(parsed.pillars);
    if (!validatedItems || !validatedQuestions || !validatedPillars) {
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
      items: validatedItems,
      checklist: sanitizeChecklistEntries(parsed.checklist, validatedItems),
      lexicalMatches: Array.isArray(parsed.lexicalMatches)
        ? parsed.lexicalMatches.filter(
            (m): m is CompiledBrief["lexicalMatches"][number] =>
              Boolean(
                m &&
                  typeof m === "object" &&
                  typeof m.id === "string" &&
                  typeof m.start === "number" &&
                  typeof m.end === "number" &&
                  m.start >= 0 &&
                  m.end > m.start &&
                  m.end <= parsed.sourceText!.length
              )
          )
        : [],
      contradictions: validateSharedContradictions(
        parsed.contradictions,
        parsed.sourceText.length
      ),
      questions: validatedQuestions,
      readinessScore:
        typeof parsed.readinessScore === "number" &&
        Number.isFinite(parsed.readinessScore)
          ? Math.min(100, Math.max(0, Math.round(parsed.readinessScore)))
          : 0,
      pillars: validatedPillars,
      downgradedHallucinations:
        typeof parsed.downgradedHallucinations === "number" &&
        Number.isFinite(parsed.downgradedHallucinations)
          ? Math.max(0, Math.round(parsed.downgradedHallucinations))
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
