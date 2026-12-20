import { maskPii, remapSpanToMasked } from "./pii";
import {
  PILLAR_KEYS,
  PILLAR_META,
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
  const seenIds = new Set<string>();
  const result: VerifiedBriefItem[] = [];

  for (const entry of rawItems) {
    if (!entry || typeof entry !== "object") return null;
    const rec = entry as Record<string, unknown>;
    if (
      typeof rec.id !== "string" ||
      !rec.id.trim() ||
      seenIds.has(rec.id) ||
      typeof rec.pillar !== "string" ||
      !VALID_PILLAR_SET.has(rec.pillar) ||
      typeof rec.label !== "string" ||
      typeof rec.claim !== "string" ||
      typeof rec.status !== "string" ||
      !VALID_EVIDENCE_STATUS.has(rec.status)
    ) {
      return null;
    }

    seenIds.add(rec.id);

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
  const seenIds = new Set<string>();
  const result: ClientQuestion[] = [];

  for (const entry of rawQuestions) {
    if (!entry || typeof entry !== "object") return null;
    const rec = entry as Record<string, unknown>;
    if (
      typeof rec.id !== "string" ||
      !rec.id.trim() ||
      seenIds.has(rec.id) ||
      (rec.priority !== "P0" && rec.priority !== "P1") ||
      typeof rec.pillar !== "string" ||
      !VALID_PILLAR_SET.has(rec.pillar) ||
      typeof rec.question !== "string" ||
      typeof rec.rationale !== "string"
    ) {
      return null;
    }
    seenIds.add(rec.id);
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
  const seenPillars = new Set<string>();
  const result: PillarScore[] = [];
  let totalWeight = 0;
  let totalEarned = 0;

  for (const entry of rawPillars) {
    if (!entry || typeof entry !== "object") return null;
    const rec = entry as Record<string, unknown>;
    if (
      typeof rec.pillar !== "string" ||
      !VALID_PILLAR_SET.has(rec.pillar) ||
      seenPillars.has(rec.pillar) ||
      typeof rec.label !== "string" ||
      typeof rec.weight !== "number" ||
      !Number.isInteger(rec.weight) ||
      typeof rec.earned !== "number" ||
      !Number.isInteger(rec.earned) ||
      typeof rec.status !== "string" ||
      !VALID_EVIDENCE_STATUS.has(rec.status)
    ) {
      return null;
    }

    const pillar = rec.pillar as PillarKey;
    const expectedWeight = PILLAR_META[pillar].weight;
    if (
      rec.weight !== expectedWeight ||
      rec.earned < 0 ||
      rec.earned > rec.weight
    ) {
      return null;
    }

    seenPillars.add(pillar);
    totalWeight += rec.weight;
    totalEarned += rec.earned;

    result.push({
      pillar,
      label: rec.label,
      weight: rec.weight,
      earned: rec.earned,
      status: rec.status as EvidenceStatus,
    });
  }

  if (
    result.length !== PILLAR_KEYS.length ||
    totalWeight !== 100 ||
    totalEarned > 100
  ) {
    return null;
  }

  return result;
}

function validateSharedContradictions(
  rawContradictions: unknown,
  sourceText: string
): ContradictionAlert[] | null {
  if (rawContradictions === undefined) return [];
  if (!Array.isArray(rawContradictions)) return null;

  const seenIds = new Set<string>();
  const result: ContradictionAlert[] = [];

  for (const entry of rawContradictions) {
    if (!entry || typeof entry !== "object") return null;
    const rec = entry as Record<string, unknown>;
    if (
      typeof rec.id !== "string" ||
      !rec.id.trim() ||
      seenIds.has(rec.id) ||
      typeof rec.title !== "string" ||
      typeof rec.description !== "string" ||
      typeof rec.quoteA !== "string" ||
      typeof rec.quoteB !== "string" ||
      !isValidTextSpan(rec.spanA, sourceText.length) ||
      !isValidTextSpan(rec.spanB, sourceText.length)
    ) {
      return null;
    }

    // Verify non-empty spans point to the exact associated quote in sourceText
    if (rec.spanA.end > rec.spanA.start) {
      const sliceA = sourceText.slice(rec.spanA.start, rec.spanA.end);
      if (sliceA.toLowerCase() !== rec.quoteA.toLowerCase()) {
        return null;
      }
    }
    if (rec.spanB.end > rec.spanB.start) {
      const sliceB = sourceText.slice(rec.spanB.start, rec.spanB.end);
      if (sliceB.toLowerCase() !== rec.quoteB.toLowerCase()) {
        return null;
      }
    }

    seenIds.add(rec.id);
    result.push({
      id: rec.id,
      title: rec.title,
      description: rec.description,
      quoteA: rec.quoteA,
      spanA: { start: rec.spanA.start, end: rec.spanA.end },
      quoteB: rec.quoteB,
      spanB: { start: rec.spanB.start, end: rec.spanB.end },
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
  const seenIds = new Set<string>();
  const valid: DeliverableChecklistItem[] = [];

  for (const entry of rawChecklist) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    if (
      typeof rec.id !== "string" ||
      !rec.id.trim() ||
      seenIds.has(rec.id) ||
      typeof rec.title !== "string" ||
      !rec.title.trim() ||
      typeof rec.pillar !== "string" ||
      !VALID_PILLAR_SET.has(rec.pillar) ||
      typeof rec.status !== "string" ||
      !VALID_CHECKLIST_STATUS.has(rec.status)
    ) {
      continue;
    }

    const isCustom = typeof rec.isCustom === "boolean" ? rec.isCustom : false;
    const sourceItemId =
      typeof rec.sourceItemId === "string" && rec.sourceItemId.trim()
        ? rec.sourceItemId
        : null;
    let status = rec.status as DeliverableChecklistItem["status"];

    // Never allow any non-custom checklist item (or any linked item) to appear
    // confirmed or completed unless its linked source requirement exists and is resolved
    if (!isCustom || sourceItemId !== null) {
      const linked = sourceItemId ? itemsById.get(sourceItemId) : undefined;
      const isSourceResolved =
        Boolean(linked) &&
        (linked!.status === "confirmed" || linked!.status === "user_confirmed");
      if (!isSourceResolved) {
        status = "blocked";
      }
    }

    seenIds.add(rec.id);
    valid.push({
      id: rec.id,
      pillar: rec.pillar as PillarKey,
      title: rec.title,
      status,
      blockerNote: typeof rec.blockerNote === "string" ? rec.blockerNote : null,
      sourceItemId,
      isCustom,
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
  const scrubbedItemsById = new Map<string, VerifiedBriefItem>();
  const scrubbedItems: VerifiedBriefItem[] = brief.items.map((item, idx) => {
    const safeId = `shared-item-${idx + 1}`;
    itemIdMap.set(item.id, safeId);
    const nextItem: VerifiedBriefItem = {
      ...item,
      id: safeId,
      label: scrubField(item.label),
      claim: scrubField(item.claim),
      verbatimQuote: item.verbatimQuote ? scrubField(item.verbatimQuote) : null,
      quoteSpan: null,
      riskNote: item.riskNote ? scrubField(item.riskNote) : null,
    };
    scrubbedItemsById.set(safeId, nextItem);
    return nextItem;
  });

  const baseChecklist =
    brief.checklist ?? buildDeliverablesChecklist(brief.items);
  const scrubbedChecklist: DeliverableChecklistItem[] = baseChecklist.map(
    (chk, idx) => {
      const mappedSourceId = chk.sourceItemId
        ? itemIdMap.get(chk.sourceItemId) ?? null
        : null;
      const linkedItem = mappedSourceId
        ? scrubbedItemsById.get(mappedSourceId)
        : undefined;
      const isResolved =
        Boolean(linkedItem) &&
        (linkedItem!.status === "confirmed" ||
          linkedItem!.status === "user_confirmed");
      const safeStatus: DeliverableChecklistItem["status"] =
        !chk.isCustom && !isResolved ? "blocked" : chk.status;

      return {
        ...chk,
        id: chk.isCustom
          ? `shared-chk-custom-${idx + 1}`
          : `shared-chk-${idx + 1}`,
        sourceItemId: mappedSourceId,
        status: safeStatus,
        title: scrubField(chk.title),
        blockerNote: chk.blockerNote ? scrubField(chk.blockerNote) : null,
      };
    }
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
    providerLabel: scrubField(brief.providerLabel),
    fallbackReason: brief.fallbackReason
      ? scrubField(brief.fallbackReason)
      : undefined,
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
    safeBrief.contradictions.map((c) => {
      const validA =
        c.spanA.end > c.spanA.start &&
        c.spanA.end <= truncatedSource.length &&
        truncatedSource
          .slice(c.spanA.start, c.spanA.end)
          .toLowerCase() === c.quoteA.toLowerCase();
      const validB =
        c.spanB.end > c.spanB.start &&
        c.spanB.end <= truncatedSource.length &&
        truncatedSource
          .slice(c.spanB.start, c.spanB.end)
          .toLowerCase() === c.quoteB.toLowerCase();
      return {
        ...c,
        spanA: validA ? c.spanA : { start: 0, end: 0 },
        spanB: validB ? c.spanB : { start: 0, end: 0 },
      };
    });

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
    const validatedContradictions = validateSharedContradictions(
      parsed.contradictions,
      parsed.sourceText
    );
    if (
      !validatedItems ||
      !validatedQuestions ||
      !validatedPillars ||
      validatedContradictions === null
    ) {
      return null;
    }

    if (parsed.checklist !== undefined && !Array.isArray(parsed.checklist)) {
      return null;
    }

    const pillarScoreSum = Math.min(
      100,
      Math.max(
        0,
        validatedPillars.reduce((sum, p) => sum + p.earned, 0)
      )
    );
    if (
      typeof parsed.readinessScore === "number" &&
      (!Number.isFinite(parsed.readinessScore) ||
        parsed.readinessScore < 0 ||
        parsed.readinessScore > 100 ||
        Math.round(parsed.readinessScore) !== pillarScoreSum)
    ) {
      return null;
    }
    const readinessScore = pillarScoreSum;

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
      contradictions: validatedContradictions,
      questions: validatedQuestions,
      readinessScore,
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
