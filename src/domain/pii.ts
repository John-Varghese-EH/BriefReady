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

const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>()]+/gi;
const PHONE_RE =
  /(?<!\d)(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{4,5}[\s.-]?\d{4,5}(?!\d)/g;
const ADDRESS_RE =
  /(?:^|\n)[ \t]*(?:(?:shipping|billing|office|postal|mailing|home)[ \t]+)?address[ \t]*[:=-][ \t]*([^\n]{6,140})/gi;

function isLikelyPhone(candidate: string): boolean {
  const digits = candidate.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 13) return false;
  // Avoid matching pure currency numbers or years without separators/prefix
  if (/^\d{4}$/.test(candidate.trim())) return false;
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

  for (const match of originalText.matchAll(URL_RE)) {
    if (match.index !== undefined) {
      rawMatches.push({
        kind: "URL",
        original: match[0],
        start: match.index,
        end: match.index + match[0].length,
      });
    }
  }

  for (const match of originalText.matchAll(PHONE_RE)) {
    if (match.index !== undefined && isLikelyPhone(match[0])) {
      rawMatches.push({
        kind: "PHONE",
        original: match[0],
        start: match.index,
        end: match.index + match[0].length,
      });
    }
  }

  for (const match of originalText.matchAll(ADDRESS_RE)) {
    const value = match[1]?.trim();
    if (
      match.index !== undefined &&
      value &&
      !/^\[(?:ADDRESS|EMAIL|PHONE|URL)_\d+\]$/i.test(value)
    ) {
      const valueOffset = match[0].lastIndexOf(value);
      if (valueOffset >= 0) {
        const start = match.index + valueOffset;
        rawMatches.push({
          kind: "ADDRESS",
          original: value,
          start,
          end: start + value.length,
        });
      }
    }
  }

  rawMatches.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return b.end - a.end;
  });

  const nonOverlapping: RawPiiMatch[] = [];
  let lastEnd = 0;
  for (const m of rawMatches) {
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
    if (allowedSet && allowedSet.has(m.original)) {
      continue;
    }
    counters[m.kind] += 1;
    const token = `[${m.kind}_${counters[m.kind]}]`;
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
  let result = text;
  for (const rep of replacements) {
    result = result.split(rep.token).join(rep.original);
  }
  return result;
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
