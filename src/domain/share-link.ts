import { maskPii, remapSpanToMasked } from "./pii";
import { type VagueCategory } from "./scanner";
import {
  PILLAR_KEYS,
  PILLAR_META,
  type ClientQuestion,
  type EvidenceStatus,
  type PillarKey,
} from "./schemas";
import {
  applyManualOverride,
  buildDeliverablesChecklist,
  computeReadinessScore,
  type ClientSignOffRecord,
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
const MAX_SHARE_HASH_PAYLOAD = 64000;
const VALID_PILLAR_SET = new Set<string>(PILLAR_KEYS);
const VALID_EVIDENCE_STATUS = new Set<string>([
  "confirmed",
  "unclear",
  "missing",
  "user_confirmed",
]);
const VALID_CHECKLIST_STATUS = new Set<string>(["confirmed", "blocked", "done"]);
const VALID_VAGUE_CATEGORIES = new Set<VagueCategory>([
  "aesthetics",
  "urgency",
  "elastic_scope",
  "comparisons",
  "hidden_complexity",
  "ownership",
  "commercial_risk",
  "custom_risk",
]);

function safeSlice(input: string, maxLen: number): string {
  if (input.length <= maxLen) return input;
  let end = maxLen;
  const lastCode = input.charCodeAt(end - 1);
  // Avoid splitting a UTF-16 surrogate pair (emoji) in half
  if (lastCode >= 0xd800 && lastCode <= 0xdbff && end > 0) {
    end -= 1;
  }
  return input.slice(0, end);
}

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
  clientSignOff?: ClientSignOffRecord;
}

function fnv1aHex(input: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).toUpperCase().padStart(8, "0");
}

export function computeClientSignOffDigest(
  brief: Pick<CompiledBrief, "projectTitle" | "items" | "readinessScore">,
  signerName: string,
  signedAtIso: string
): string {
  const canonicalPayload = JSON.stringify({
    v: 1,
    t: brief.projectTitle.trim(),
    s: Math.round(brief.readinessScore),
    n: signerName.trim(),
    at: signedAtIso.trim(),
    items: brief.items.map((i) => ({
      p: i.pillar,
      l: i.label.trim(),
      c: i.claim.trim(),
      st: i.status,
    })),
  });
  const laneA = fnv1aHex(canonicalPayload, 0x811c9dc5);
  const laneB = fnv1aHex(`br-signoff:${canonicalPayload}`, 0x9e3779b1);
  return `${laneA}${laneB}`;
}

export function applyClientSignOff(
  brief: CompiledBrief,
  answersByItemId: Record<string, string>,
  signerName: string,
  signedAtIso: string = new Date().toISOString()
): CompiledBrief {
  const cleanSigner = signerName.trim();
  if (!cleanSigner) {
    throw new Error("Signer name is required to confirm sign-off.");
  }

  let updated = brief;
  for (const [itemId, answer] of Object.entries(answersByItemId)) {
    const trimmed = answer.trim();
    if (!trimmed) continue;
    updated = applyManualOverride(updated, itemId, trimmed);
  }

  const resolvedCount = updated.items.filter(
    (i) => i.status === "confirmed" || i.status === "user_confirmed"
  ).length;
  const totalCount = updated.items.length;
  const digest = computeClientSignOffDigest(updated, cleanSigner, signedAtIso);

  return {
    ...updated,
    clientSignOff: {
      signerName: cleanSigner,
      signedAtIso,
      resolvedCount,
      totalCount,
      digest,
    },
  };
}

export function verifyClientSignOff(brief: CompiledBrief): {
  signed: boolean;
  valid: boolean;
  record: ClientSignOffRecord | null;
} {
  const rec = brief.clientSignOff;
  if (!rec) return { signed: false, valid: false, record: null };
  if (
    !rec.signerName?.trim() ||
    !rec.signedAtIso?.trim() ||
    !/^[0-9A-F]{16}$/.test(rec.digest)
  ) {
    return { signed: true, valid: false, record: rec };
  }
  const expected = computeClientSignOffDigest(
    brief,
    rec.signerName,
    rec.signedAtIso
  );
  return {
    signed: true,
    valid: expected === rec.digest,
    record: rec,
  };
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
  sourceText: string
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

    const verbatimQuote =
      typeof rec.verbatimQuote === "string" ? rec.verbatimQuote : null;
    let quoteSpan: TextSpan | null = null;
    if (
      rec.quoteSpan !== null &&
      rec.quoteSpan !== undefined &&
      isValidTextSpan(rec.quoteSpan, sourceText.length) &&
      rec.quoteSpan.end > rec.quoteSpan.start
    ) {
      const slice = sourceText.slice(rec.quoteSpan.start, rec.quoteSpan.end);
      if (
        !verbatimQuote ||
        slice.toLowerCase() === verbatimQuote.toLowerCase()
      ) {
        quoteSpan = { start: rec.quoteSpan.start, end: rec.quoteSpan.end };
      }
    }

    result.push({
      id: rec.id,
      pillar: rec.pillar as PillarKey,
      label: rec.label,
      claim: rec.claim,
      status: rec.status as EvidenceStatus,
      verbatimQuote,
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

    const severity =
      rec.severity === "high" ||
      rec.severity === "medium" ||
      rec.severity === "low"
        ? rec.severity
        : "high";
    seenIds.add(rec.id);
    result.push({
      id: rec.id,
      title: rec.title,
      description: rec.description,
      severity,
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
  const sharedSourceText = safeSlice(
    scrubbedSource.maskedText,
    MAX_SHARED_SOURCE_LEN
  );
  // Apply source PII token map first so placeholder numbering stays consistent
  // across sourceText, quotes, claims, and questions before masking any extra PII
  const sourcePiiEntries = [...scrubbedSource.replacements].sort(
    (a, b) => b.original.length - a.original.length
  );
  const scrubField = (value: string): string => {
    let working = value;
    for (const rep of sourcePiiEntries) {
      if (rep.original && working.includes(rep.original)) {
        working = working.split(rep.original).join(rep.token);
      }
    }
    return maskPii(working, allowlist).maskedText;
  };

  // Anonymize item IDs so PII embedded in model-generated IDs cannot leak
  const itemIdMap = new Map<string, string>();
  const scrubbedItemsById = new Map<string, VerifiedBriefItem>();
  const scrubbedItems: VerifiedBriefItem[] = brief.items.map((item, idx) => {
    const safeId = `shared-item-${idx + 1}`;
    itemIdMap.set(item.id, safeId);
    let remappedSpan: TextSpan | null = null;
    if (item.quoteSpan && item.quoteSpan.end > item.quoteSpan.start) {
      const mapped = remapSpanToMasked(
        item.quoteSpan.start,
        item.quoteSpan.end,
        scrubbedSource.replacements
      );
      if (mapped.end > mapped.start && mapped.end <= sharedSourceText.length) {
        remappedSpan = mapped;
      }
    }
    const nextItem: VerifiedBriefItem = {
      ...item,
      id: safeId,
      label: scrubField(item.label),
      claim: scrubField(item.claim),
      verbatimQuote: remappedSpan
        ? sharedSourceText.slice(remappedSpan.start, remappedSpan.end)
        : item.verbatimQuote
          ? scrubField(item.verbatimQuote)
          : null,
      quoteSpan: remappedSpan,
      riskNote: item.riskNote ? scrubField(item.riskNote) : null,
      originalBeforeOverride: undefined,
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
        severity: c.severity ?? "high",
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

  const truncatedSource = safeSlice(safeBrief.sourceText, MAX_SHARED_SOURCE_LEN);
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

  const safeClientSignOff = (() => {
    if (!safeBrief.clientSignOff) return undefined;
    const rawName = safeBrief.clientSignOff.signerName.trim();
    const cleanName = options?.scrubPii
      ? maskPii(rawName, options.allowlist).maskedText
      : rawName;
    const signedAtIso = safeBrief.clientSignOff.signedAtIso;
    const resolvedCount = safeBrief.items.filter(
      (i) => i.status === "confirmed" || i.status === "user_confirmed"
    ).length;
    const recomputedDigest = computeClientSignOffDigest(
      {
        projectTitle: safeBrief.projectTitle,
        items: safeBrief.items,
        readinessScore: safeBrief.readinessScore,
      },
      cleanName,
      signedAtIso
    );
    return {
      signerName: cleanName,
      signedAtIso,
      resolvedCount,
      totalCount: safeBrief.items.length,
      digest: recomputedDigest,
    };
  })();

  const snapshot: ShareSnapshot = {
    version: 1,
    projectTitle: safeBrief.projectTitle,
    summary: safeBrief.summary,
    readinessScore: safeBrief.readinessScore,
    providerLabel: safeBrief.providerLabel,
    sourceText: truncatedSource,
    items: safeBrief.items.map((item) => ({
      ...item,
      originalBeforeOverride: undefined,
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
    ...(safeClientSignOff ? { clientSignOff: safeClientSignOff } : {}),
  };

  let encoded = toBase64Url(JSON.stringify(snapshot));
  // Keep generated hashes within parseShareHash's 64k limit by omitting
  // recomputable lexicalMatches first if the payload is very large.
  if (encoded.length > MAX_SHARE_HASH_PAYLOAD) {
    snapshot.lexicalMatches = [];
    encoded = toBase64Url(JSON.stringify(snapshot));
  }
  return `${SHARE_PREFIX}${encoded}`;
}

export function parseShareHash(hash: string): CompiledBrief | null {
  if (!hash || !hash.startsWith(SHARE_PREFIX)) return null;
  try {
    const raw = hash.slice(SHARE_PREFIX.length);
    if (!raw || raw.length > MAX_SHARE_HASH_PAYLOAD) return null;
    const parsed = JSON.parse(fromBase64Url(raw)) as Partial<ShareSnapshot>;
    if (
      parsed.version !== 1 ||
      typeof parsed.projectTitle !== "string" ||
      typeof parsed.sourceText !== "string"
    ) {
      return null;
    }

    const validatedItems = validateSharedItems(parsed.items, parsed.sourceText);
    const validatedQuestions = validateSharedQuestions(parsed.questions);
    const validatedPillars = validateSharedPillars(parsed.pillars);
    const validatedContradictions = validateSharedContradictions(
      parsed.contradictions,
      parsed.sourceText
    );
    const validatedLexicalMatches = (() => {
      if (parsed.lexicalMatches === undefined) return [];
      if (!Array.isArray(parsed.lexicalMatches)) return null;
      const out: CompiledBrief["lexicalMatches"] = [];
      for (const m of parsed.lexicalMatches) {
        if (
          !m ||
          typeof m !== "object" ||
          typeof m.id !== "string" ||
          typeof m.term !== "string" ||
          typeof m.riskReason !== "string" ||
          typeof m.category !== "string" ||
          !VALID_VAGUE_CATEGORIES.has(m.category as VagueCategory) ||
          typeof m.start !== "number" ||
          typeof m.end !== "number" ||
          !Number.isInteger(m.start) ||
          !Number.isInteger(m.end) ||
          m.start < 0 ||
          m.end <= m.start ||
          m.end > parsed.sourceText!.length
        ) {
          return null;
        }
        out.push({
          id: m.id,
          term: m.term,
          riskReason: m.riskReason,
          category: m.category as VagueCategory,
          start: m.start,
          end: m.end,
        });
      }
      return out;
    })();
    if (
      !validatedItems ||
      !validatedQuestions ||
      !validatedPillars ||
      validatedContradictions === null ||
      validatedLexicalMatches === null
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
    const computedFromItems = computeReadinessScore(validatedItems);
    if (
      pillarScoreSum !== computedFromItems.score ||
      (typeof parsed.readinessScore === "number" &&
        (!Number.isFinite(parsed.readinessScore) ||
          parsed.readinessScore < 0 ||
          parsed.readinessScore > 100 ||
          Math.round(parsed.readinessScore) !== pillarScoreSum))
    ) {
      return null;
    }
    const readinessScore = computedFromItems.score;

    let validatedSignOff: ClientSignOffRecord | undefined;
    if (parsed.clientSignOff !== undefined) {
      const rec = parsed.clientSignOff as Partial<ClientSignOffRecord> | null;
      if (
        !rec ||
        typeof rec !== "object" ||
        typeof rec.signerName !== "string" ||
        !rec.signerName.trim() ||
        typeof rec.signedAtIso !== "string" ||
        !rec.signedAtIso.trim() ||
        typeof rec.digest !== "string" ||
        !/^[0-9A-F]{16}$/.test(rec.digest)
      ) {
        return null;
      }
      const expectedDigest = computeClientSignOffDigest(
        {
          projectTitle: parsed.projectTitle,
          items: validatedItems,
          readinessScore,
        },
        rec.signerName,
        rec.signedAtIso
      );
      if (expectedDigest !== rec.digest) {
        return null;
      }
      const resolvedCount = validatedItems.filter(
        (i) => i.status === "confirmed" || i.status === "user_confirmed"
      ).length;
      validatedSignOff = {
        signerName: rec.signerName.trim(),
        signedAtIso: rec.signedAtIso.trim(),
        resolvedCount,
        totalCount: validatedItems.length,
        digest: rec.digest,
      };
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
      lexicalMatches: validatedLexicalMatches,
      contradictions: validatedContradictions,
      questions: validatedQuestions,
      readinessScore,
      pillars: computedFromItems.pillars,
      downgradedHallucinations:
        typeof parsed.downgradedHallucinations === "number" &&
        Number.isFinite(parsed.downgradedHallucinations)
          ? Math.max(0, Math.round(parsed.downgradedHallucinations))
          : 0,
      ...(validatedSignOff ? { clientSignOff: validatedSignOff } : {}),
    };
  } catch {
    return null;
  }
}

export function buildImportHash(text: string): string {
  return `${IMPORT_PREFIX}${toBase64Url(safeSlice(text, 8000))}`;
}

export const INTEGRITY_MISMATCH_MESSAGE =
  "Integrity Mismatch: Shared link content was modified outside verified quotes.";

export interface ShareHashVerificationResult {
  brief: CompiledBrief | null;
  integrityMismatch: boolean;
}

export function verifySharedBriefIntegrity(
  brief: CompiledBrief
): ShareHashVerificationResult {
  let integrityMismatch = false;
  const sourceLower = brief.sourceText;
  const verifiedItems = brief.items.map((item) => {
    if (item.status === "missing" || item.status === "user_confirmed") {
      return item;
    }
    const quote = item.verbatimQuote?.trim() ?? "";
    const hasExactQuote =
      quote.length > 0 &&
      (sourceLower.includes(quote) ||
        sourceLower.toLowerCase().includes(quote.toLowerCase()));
    if (!hasExactQuote) {
      integrityMismatch = true;
      return {
        ...item,
        claim: "To be confirmed",
        status: "missing" as const,
        verbatimQuote: null,
        quoteSpan: null,
        downgradedFromAi: true,
      };
    }
    return item;
  });

  const recomputed = computeReadinessScore(verifiedItems);
  if (Math.round(brief.readinessScore) !== recomputed.score) {
    integrityMismatch = true;
  }

  return {
    brief: {
      ...brief,
      items: verifiedItems,
      pillars: recomputed.pillars,
      readinessScore: recomputed.score,
    },
    integrityMismatch,
  };
}

export function parseShareHashWithIntegrity(
  hash: string
): ShareHashVerificationResult {
  if (!hash || !hash.startsWith(SHARE_PREFIX)) {
    return { brief: null, integrityMismatch: false };
  }
  const parsed = parseShareHash(hash);
  if (!parsed) {
    return { brief: null, integrityMismatch: true };
  }
  return verifySharedBriefIntegrity(parsed);
}

const SHARE_REPLY_PREFIX = "#brief-reply=";

export interface ClientReplyPayload {
  version: 1;
  answers: Record<string, string>;
}

export function buildClientReplyHash(answers: Record<string, string>): string {
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(answers)) {
    const k = key.trim().slice(0, 80);
    const v = value.trim().slice(0, 800);
    if (k && v) cleaned[k] = v;
  }
  const payload: ClientReplyPayload = { version: 1, answers: cleaned };
  return `${SHARE_REPLY_PREFIX}${toBase64Url(JSON.stringify(payload))}`;
}

export function parseClientReplyHash(hash: string): Record<string, string> | null {
  if (!hash || !hash.startsWith(SHARE_REPLY_PREFIX)) return null;
  try {
    const raw = hash.slice(SHARE_REPLY_PREFIX.length);
    if (!raw || raw.length > 32_768) return null;
    const parsed = JSON.parse(fromBase64Url(raw)) as Partial<ClientReplyPayload>;
    if (
      parsed.version !== 1 ||
      !parsed.answers ||
      typeof parsed.answers !== "object" ||
      Array.isArray(parsed.answers)
    ) {
      return null;
    }
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed.answers)) {
      if (typeof v === "string" && k.trim() && v.trim()) {
        clean[k.trim().slice(0, 80)] = v.trim().slice(0, 800);
      }
    }
    return Object.keys(clean).length > 0 ? clean : null;
  } catch {
    return null;
  }
}

export function mergeClientRepliesIntoBrief(
  brief: CompiledBrief,
  answers: Record<string, string>
): { brief: CompiledBrief; mergedCount: number } {
  let mergedCount = 0;
  const resolvedPillars = new Map<string, string[]>();
  const answeredIds = new Set<string>();

  for (const q of brief.questions) {
    const reply = answers[q.id]?.trim();
    if (!reply) continue;
    answeredIds.add(q.id);
    mergedCount += 1;
    const list = resolvedPillars.get(q.pillar) ?? [];
    list.push(reply);
    resolvedPillars.set(q.pillar, list);
  }

  if (mergedCount === 0) {
    return { brief, mergedCount: 0 };
  }

  const updatedItems = brief.items.map((item) => {
    const pillarReplies = resolvedPillars.get(item.pillar);
    if (!pillarReplies || pillarReplies.length === 0) return item;
    if (item.status === "confirmed") return item;
    return {
      ...item,
      claim: pillarReplies.join(" | "),
      status: "user_confirmed" as const,
      riskNote: "Confirmed via client reply link.",
    };
  });

  const recomputed = computeReadinessScore(updatedItems);
  const remainingQuestions = brief.questions.filter((q) => !answeredIds.has(q.id));

  return {
    brief: {
      ...brief,
      items: updatedItems,
      pillars: recomputed.pillars,
      readinessScore: recomputed.score,
      questions: remainingQuestions,
    },
    mergedCount,
  };
}

export function parseImportHash(hash: string): string | null {
  if (!hash || !hash.startsWith(IMPORT_PREFIX)) return null;
  try {
    const raw = hash.slice(IMPORT_PREFIX.length);
    if (!raw || raw.length > 48000) return null;
    const decoded = fromBase64Url(raw).trim();
    return decoded ? safeSlice(decoded, 8000) : null;
  } catch {
    return null;
  }
}

export function stripImportHashFromHistory(
  loc: Pick<Location, "hash" | "pathname" | "search"> | undefined =
    typeof window !== "undefined" ? window.location : undefined,
  hist: Pick<History, "replaceState"> | undefined =
    typeof window !== "undefined" ? window.history : undefined
): boolean {
  if (!loc || !hist || typeof hist.replaceState !== "function") return false;
  if (!loc.hash || !loc.hash.startsWith(IMPORT_PREFIX)) return false;
  hist.replaceState(null, "", `${loc.pathname}${loc.search}`);
  return true;
}
