export interface PiiReplacement {
  token: string;
  original: string;
  originalStart: number;
  originalEnd: number;
  maskedStart: number;
  maskedEnd: number;
}

export interface PiiMaskResult {
  maskedText: string;
  replacements: PiiReplacement[];
  maskedCount: number;
}

interface RawPiiMatch {
  kind: "EMAIL" | "URL" | "PHONE" | "ADDRESS";
  original: string;
  start: number;
  end: number;
}

// Lookbehind prevents quadratic backtracking across dotted runs without '@'
const EMAIL_RE =
  /(?<![A-Z0-9._%+-])[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>()]+/gi;
// Covers E.164 international (+1-555-234-5678, +44 7700 900077, +91 98765 43210),
// North American 3-3-4 ((415) 555-0192, 415-555-0192), UK (07700 900077), and 10-digit formats
const PHONE_RE =
  /(?<!\d)(?:\+\d{1,3}[\s.-]?(?:\(?\d{1,4}\)?[\s.-]?){2,4}\d{2,5}|\(\d{3}\)[\s.-]?\d{3}[\s.-]?\d{4}|\d{3}[\s.-]\d{3}[\s.-]\d{4}|\d{5}[\s.-]\d{5,6}|\d{10})(?!\d)/g;
const ADDRESS_RE =
  /\b(?:(?:shipping|billing|office|postal|mailing|home|street)[ \t]+)?address[ \t]*[:=-][ \t]*([^\n;]{6,}?)(?=(?:[ \t]*,[ \t]*(?:(?:and|or)[ \t]+)?(?:see|visit|email|call|contact|phone|tel|https?:\/\/|www\.)|[ \t]*[;\n]|$))/gi;
const UNLABELED_ADDRESS_RE =
  /\b\d{1,5}[A-Za-z]?(?:[/-]\d{1,4}[A-Za-z]?)?[ \t]+(?:[A-Za-z0-9.'-]+[ \t]+){1,4}(?:Road|Rd\.?|Street|St\.?|Avenue|Ave\.?|Boulevard|Blvd\.?|Lane|Ln\.?|Drive|Dr\.?|Terrace|Court|Ct\.?|Way|Cross|Marg|Circle|Parkway|Pkwy\.?|Plaza|Nagar|Colony)(?:[ \t]*,[ \t]*(?!(?:(?:and|or)[ \t]+)?(?:see|visit|email|call|contact|phone|tel|https?:\/\/|www\.))[A-Za-z0-9][A-Za-z0-9 '-]{1,39}?){1,4}(?=(?:[ \t]*,?[ \t]+(?:and|or)[ \t]+(?:see|visit|email|call|contact|phone|tel|https?:\/\/|www\.)|[ \t]*,[ \t]*(?:see|visit|email|call|contact|phone|tel|https?:\/\/|www\.)|[ \t]*[;.\n]|$))/gi;

function trimUrlMatch(raw: string): string {
  let result = raw;
  // Strip trailing sentence punctuation and unmatched closing brackets
  while (result.length > 0) {
    const last = result[result.length - 1];
    if (/[.,;:!?'"`]/.test(last)) {
      result = result.slice(0, -1);
      continue;
    }
    if (last === ")" && (result.match(/\(/g)?.length ?? 0) < (result.match(/\)/g)?.length ?? 0)) {
      result = result.slice(0, -1);
      continue;
    }
    if (last === "]" && (result.match(/\[/g)?.length ?? 0) < (result.match(/\]/g)?.length ?? 0)) {
      result = result.slice(0, -1);
      continue;
    }
    if (last === "}" && (result.match(/\{/g)?.length ?? 0) < (result.match(/\}/g)?.length ?? 0)) {
      result = result.slice(0, -1);
      continue;
    }
    break;
  }
  return result;
}

function isLikelyPhone(
  candidate: string,
  sourceText: string,
  startIndex: number
): boolean {
  const trimmed = candidate.trim();
  const digits = trimmed.replace(/\D/g, "");
  // ITU-T E.164 allows up to 15 digits; require >= 10 digits unless prefixed with '+'
  const hasPlus = trimmed.startsWith("+");
  if (digits.length > 15) return false;
  if (hasPlus ? digits.length < 8 : digits.length < 10) return false;

  // Reject currency-prefixed or currency-suffixed ranges (e.g. "₹15000-25000", "25000-50000 rupees")
  const before = sourceText.slice(Math.max(0, startIndex - 12), startIndex);
  const after = sourceText.slice(
    startIndex + candidate.length,
    Math.min(sourceText.length, startIndex + candidate.length + 20)
  );
  if (/[₹$€£¥]\s*$/.test(before) || /\b(?:rs\.?|inr|usd|eur|gbp)\s*$/i.test(before)) {
    return false;
  }
  if (/^\s*(?:rupees?|inr|usd|eur|gbp|dollars?|euros?|pounds?|\/(?:mo|month|yr|year|hr|hour|night))\b/i.test(after)) {
    return false;
  }

  // Reject bare round-thousand numeric ranges like "15000-25000" or "25000-50000"
  if (!hasPlus && /^\d+000\s*-\s*\d+000$/.test(trimmed)) {
    return false;
  }

  return true;
}

export function maskPii(
  originalText: string,
  allowlist?: ReadonlySet<string> | string[]
): PiiMaskResult {
  if (!originalText) {
    return { maskedText: "", replacements: [], maskedCount: 0 };
  }

  const allowedSet =
    allowlist instanceof Set
      ? allowlist
      : allowlist
        ? new Set(allowlist)
        : null;

  const rawMatches: RawPiiMatch[] = [];

  if (originalText.includes("@")) {
    for (const match of originalText.matchAll(EMAIL_RE)) {
      if (match.index !== undefined) {
        rawMatches.push({
          kind: "EMAIL",
          original: match[0],
          start: match.index,
          end: match.index + match[0].length,
        });
      }
    }
  }

  for (const match of originalText.matchAll(URL_RE)) {
    if (match.index !== undefined) {
      const cleanedUrl = trimUrlMatch(match[0]);
      if (cleanedUrl.length >= 4) {
        rawMatches.push({
          kind: "URL",
          original: cleanedUrl,
          start: match.index,
          end: match.index + cleanedUrl.length,
        });
      }
    }
  }

  for (const match of originalText.matchAll(PHONE_RE)) {
    if (
      match.index !== undefined &&
      isLikelyPhone(match[0], originalText, match.index)
    ) {
      rawMatches.push({
        kind: "PHONE",
        original: match[0],
        start: match.index,
        end: match.index + match[0].length,
      });
    }
  }

  const labeledAddressSpans: Array<{ start: number; end: number }> = [];
  for (const match of originalText.matchAll(ADDRESS_RE)) {
    const value = match[1]?.trim().replace(/[,;]+$/, "").trim();
    if (
      match.index !== undefined &&
      value &&
      !/^\[(?:ADDRESS|EMAIL|PHONE|URL)_\d+\]$/i.test(value)
    ) {
      const valueOffset = match[0].lastIndexOf(value);
      if (valueOffset >= 0) {
        const start = match.index + valueOffset;
        const end = start + value.length;
        labeledAddressSpans.push({ start, end });
        rawMatches.push({
          kind: "ADDRESS",
          original: value,
          start,
          end,
        });
      }
    }
  }

  for (const match of originalText.matchAll(UNLABELED_ADDRESS_RE)) {
    if (match.index === undefined) continue;
    const value = match[0].trim().replace(/[.,;:\s]+$/, "").trim();
    if (!value || value.length < 10) continue;
    const start = match.index;
    const end = start + value.length;
    const insideLabeled = labeledAddressSpans.some(
      (s) => start >= s.start && end <= s.end
    );
    if (insideLabeled) continue;
    rawMatches.push({
      kind: "ADDRESS",
      original: value,
      start,
      end,
    });
  }

  // Filter out allowlisted values BEFORE overlap resolution so allowlisting a
  // containing address never swallows and leaks an inner email, URL, or phone.
  const filteredMatches = allowedSet
    ? rawMatches.filter((m) => !allowedSet.has(m.original))
    : rawMatches;

  filteredMatches.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return b.end - a.end;
  });

  const nonOverlapping: RawPiiMatch[] = [];
  let lastEnd = 0;
  for (const m of filteredMatches) {
    if (m.start >= lastEnd) {
      nonOverlapping.push(m);
      lastEnd = m.end;
    }
  }

  const counters = { EMAIL: 0, URL: 0, PHONE: 0, ADDRESS: 0 };
  const replacements: PiiReplacement[] = [];
  let maskedText = "";
  let origCursor = 0;

  for (const m of nonOverlapping) {
    let token: string;
    do {
      counters[m.kind] += 1;
      token = `[${m.kind}_${counters[m.kind]}]`;
    } while (originalText.includes(token));

    maskedText += originalText.slice(origCursor, m.start);
    const maskedStart = maskedText.length;
    maskedText += token;
    const maskedEnd = maskedText.length;

    replacements.push({
      token,
      original: m.original,
      originalStart: m.start,
      originalEnd: m.end,
      maskedStart,
      maskedEnd,
    });
    origCursor = m.end;
  }

  maskedText += originalText.slice(origCursor);

  return {
    maskedText,
    replacements,
    maskedCount: replacements.length,
  };
}

export function unmaskText(
  text: string,
  replacements: PiiReplacement[]
): string {
  if (!text || replacements.length === 0) return text;
  const tokenMap = new Map<string, string>();
  for (const rep of replacements) {
    tokenMap.set(rep.token, rep.original);
  }
  // Single-pass regex replacement prevents cascading expansion when an original
  // value itself happens to contain another placeholder string. Also matches
  // bare tokens (e.g. "URL_1") when an AI paraphrases away the square brackets.
  return text.replace(
    /\[((?:EMAIL|URL|PHONE|ADDRESS)_\d+)\]|\b((?:EMAIL|URL|PHONE|ADDRESS)_\d+)\b/g,
    (match, bracketed: string | undefined, bare: string | undefined) => {
      const key = `[${bracketed ?? bare}]`;
      return tokenMap.get(key) ?? match;
    }
  );
}

function mapMaskedPosToOriginal(
  pos: number,
  replacements: PiiReplacement[],
  isEnd: boolean
): number {
  let delta = 0;
  for (const rep of replacements) {
    if (pos < rep.maskedStart) {
      return pos + delta;
    }
    if (pos >= rep.maskedStart && pos <= rep.maskedEnd) {
      if (pos === rep.maskedStart) return rep.originalStart;
      if (pos === rep.maskedEnd) return rep.originalEnd;
      return isEnd ? rep.originalEnd : rep.originalStart;
    }
    delta += rep.original.length - rep.token.length;
  }
  return pos + delta;
}

export function remapSpanToOriginal(
  maskedStart: number,
  maskedEnd: number,
  replacements: PiiReplacement[]
): { start: number; end: number } {
  if (replacements.length === 0) {
    return { start: maskedStart, end: maskedEnd };
  }
  return {
    start: mapMaskedPosToOriginal(maskedStart, replacements, false),
    end: mapMaskedPosToOriginal(maskedEnd, replacements, true),
  };
}

function mapOriginalPosToMasked(
  pos: number,
  replacements: PiiReplacement[],
  isEnd: boolean
): number {
  let delta = 0;
  for (const rep of replacements) {
    if (pos < rep.originalStart) {
      return pos + delta;
    }
    if (pos >= rep.originalStart && pos <= rep.originalEnd) {
      if (pos === rep.originalStart) return rep.maskedStart;
      if (pos === rep.originalEnd) return rep.maskedEnd;
      return isEnd ? rep.maskedEnd : rep.maskedStart;
    }
    delta += rep.token.length - rep.original.length;
  }
  return pos + delta;
}

export function remapSpanToMasked(
  originalStart: number,
  originalEnd: number,
  replacements: PiiReplacement[]
): { start: number; end: number } {
  if (replacements.length === 0) {
    return { start: originalStart, end: originalEnd };
  }
  return {
    start: mapOriginalPosToMasked(originalStart, replacements, false),
    end: mapOriginalPosToMasked(originalEnd, replacements, true),
  };
}
