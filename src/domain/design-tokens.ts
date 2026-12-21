export interface ColorTokenMatch {
  start: number;
  end: number;
  raw: string;
  previewCss: string;
}

export interface FontTokenMatch {
  start: number;
  end: number;
  name: string;
}

export interface DesignTokensResult {
  colors: ColorTokenMatch[];
  fonts: FontTokenMatch[];
  uniqueColors: string[];
  uniqueFonts: string[];
  uiComponents: string[];
}

// Strict hex (3/6/8) or word-bounded CSS color functions with numeric/unit arguments only
const COLOR_RE =
  /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b|\b(?:rgba?|hsla?|oklch|oklab|lch|lab)\(\s*[\d.,%+\-\s/a-z]{3,56}\)/gi;

const SAFE_CSS_COLOR_ARGS_RE =
  /^(?:rgba?|hsla?|oklch|oklab|lch|lab)\(\s*(?:\d+(?:\.\d+)?|\.\d+)(?:%|deg|rad|grad|turn)?(?:\s*,\s*|\s+)(?:\d+(?:\.\d+)?|\.\d+)%?(?:\s*,\s*|\s+)(?:\d+(?:\.\d+)?|\.\d+)(?:%|deg|rad|grad|turn)?(?:\s*(?:,|\/)\s*(?:\d+(?:\.\d+)?|\.\d+)%?)?\s*\)$/i;

const TICKET_PREFIX_RE =
  /\b(?:ticket|issue|order|room|ext|invoice|pr|bug|item|no\.?|number|step|page|chapter|line|error|http|case|ref|id)\s*$/i;

const FONT_CLASSIFICATION_SUFFIX =
  "(?:Sans|Serif|Mono|Display|Grotesk|Grotesque|Condensed|Slab|Script|Rounded|Neue|Geist|Inter|Roboto|Poppins|Lato|Open Sans|Montserrat|Avenir|Futura|Georgia|Helvetica|Verdana|Tahoma|Times|Courier|Arial|Satoshi|Manrope|Outfit|Fraunces|Figtree|Switzer|Syne|Nunito|Raleway|Merriweather|Work Sans|Bricolage)";

// Words that are common in ordinary English prose when appearing alone without font context
const AMBIGUOUS_SINGLE_FONT_WORDS = new Set([
  "display",
  "times",
  "georgia",
  "courier",
  "outfit",
  "script",
  "rounded",
  "slab",
  "condensed",
  "sans",
  "serif",
  "mono",
]);

const FONT_CONTEXT_RE =
  /(?:(?<!-)\bfont(?!-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black)\b)|\b(?:typeface|typography|heading|headings|body)\b|(?<!font-)\b(?:regular|medium|semibold|bold|italic)\b|\b\d{2}px\b|\b[1-9]00\b)/i;

const FONT_WEIGHT_WORD =
  "(?:Thin|ExtraLight|UltraLight|Light|Regular|Normal|Medium|SemiBold|Semi-Bold|Bold|ExtraBold|UltraBold|Black|Heavy|Italic)";

const FONT_STOP_WORDS = new Set([
  "primary",
  "secondary",
  "brand",
  "accent",
  "background",
  "main",
  "text",
  "body",
  "default",
  "screen",
  "section",
  "header",
  "title",
  "card",
  "price",
  "status",
  "success",
  "error",
  "warning",
  "info",
  "border",
  "divider",
  "surface",
  "light",
  "dark",
  "ui",
  "label",
  "input",
  "button",
  "press",
  "hover",
  "active",
  "muted",
  "slate",
  "gray",
  "grey",
  "white",
  "black",
  "warm",
  "deep",
  "soft",
  "forest",
  "pure",
  "charcoal",
  "emerald",
  "sand",
  "stone",
  "rust",
  "sage",
  "taupe",
  "ink",
  "font",
  "family",
  "weight",
  "size",
  "line",
  "height",
  "letter",
  "spacing",
  "usage",
  "style",
  "role",
  "token",
  "name",
  "hex",
  "code",
  "app",
  "payout",
  "host",
  "upcoming",
  "activity",
  "feed",
  "listing",
  "nightly",
  "rate",
  "property",
  "amenities",
  "search",
  "bar",
  "sticky",
  "footer",
  "modal",
  "sheets",
  "sheet",
  "need",
  "want",
  "have",
  "can",
  "will",
  "with",
  "from",
  "that",
  "this",
  "your",
  "their",
  "for",
  "and",
  "the",
  "use",
  "using",
  "plus",
  "retina",
]);

function normalizeFontCandidate(raw: string): string | null {
  const cleaned = raw.trim().replace(/^["'`]+|["'`,.;:]+$/g, "").trim();
  if (cleaned.length < 2 || cleaned.length > 40) return null;

  const words = cleaned.split(/\s+/);
  if (words.length > 4) return null;

  // Strip trailing label words accidentally captured before a font name
  while (
    words.length > 1 &&
    FONT_STOP_WORDS.has(words[0].toLowerCase()) &&
    words[0].toLowerCase() !== "plus" &&
    words[0].toLowerCase() !== "open" &&
    words[0].toLowerCase() !== "work" &&
    words[0].toLowerCase() !== "source"
  ) {
    words.shift();
  }

  const candidate = words.join(" ");
  if (!candidate || candidate.length < 2) return null;
  if (words.every((w) => FONT_STOP_WORDS.has(w.toLowerCase()))) return null;
  if (/^\d+$/.test(candidate)) return null;
  if (/^[a-z]/.test(candidate) && candidate.length > 10 && !/[\s-]/.test(candidate)) {
    return null;
  }
  return candidate;
}

const UI_COMPONENT_RE =
  /\b(?:hero\s+\w+\s+card|activity\s+feed|photo\s+carousel|carousel|modal\s+sheets?|filter\s+chips?|summary\s+cards?|search\s+bar|sticky\s+footer|pricing\s+table|data\s+table|sidebar|navbar|bottom\s+sheet|date\s+picker|dropdown|accordion|tooltip|toast|drawer|avatar|badge)\b/gi;

export function extractDesignTokens(sourceText: string): DesignTokensResult {
  if (!sourceText) {
    return {
      colors: [],
      fonts: [],
      uniqueColors: [],
      uniqueFonts: [],
      uiComponents: [],
    };
  }

  // 1. Colors (Hex 3/6/8 + strictly validated functional CSS colors)
  const colors: ColorTokenMatch[] = [];
  for (const m of sourceText.matchAll(COLOR_RE)) {
    if (m.index === undefined) continue;
    const raw = m[0];
    if (raw.startsWith("#")) {
      const before = sourceText[m.index - 1];
      if (before && /[A-Za-z0-9]/.test(before)) continue;
      // Avoid matching numeric issue/ticket/invoice IDs like "Ticket #404" or "Ticket #123456"
      if (/^#\d{3,8}$/.test(raw)) {
        const prefixWindow = sourceText.slice(Math.max(0, m.index - 24), m.index);
        if (TICKET_PREFIX_RE.test(prefixWindow)) continue;
      }
    } else if (!SAFE_CSS_COLOR_ARGS_RE.test(raw)) {
      continue;
    }
    colors.push({
      start: m.index,
      end: m.index + raw.length,
      raw,
      previewCss: raw.startsWith("#") ? raw.toUpperCase() : raw,
    });
  }

  // 2. Fonts (structural + explicit label + typographic suffix, no narrow hardcoded list)
  const fontCandidates: FontTokenMatch[] = [];

  const pushFont = (start: number, raw: string) => {
    const name = normalizeFontCandidate(raw);
    if (!name) return;
    // Match the normalized words back onto raw with flexible whitespace so
    // multi-space raw spans like "Plus   Jakarta   Sans" map exact offsets
    const escapedPattern = name
      .split(" ")
      .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("\\s+");
    const exactMatch = new RegExp(escapedPattern, "i").exec(raw);
    const actualStart = start + (exactMatch ? exactMatch.index : 0);
    const actualLen = exactMatch ? exactMatch[0].length : name.length;
    fontCandidates.push({
      start: actualStart,
      end: actualStart + actualLen,
      name,
    });
  };

  // A) Explicit declarations: "font: Satoshi", "font-family: 'IBM Plex Sans'", "typeface: Neue Haas"
  //    Uses ':' or '=' only (never '-') so CSS utilities like "font-semibold" are excluded.
  const explicitRe =
    /\b(?:font(?:-family)?|typeface)\s*[:=]\s*['"]?([A-Za-z][A-Za-z0-9\s-]{1,36}?)(?=['"\n,;/()]|$)/gi;
  for (const m of sourceText.matchAll(explicitRe)) {
    if (m.index === undefined || !m[1]) continue;
    const valOffset = m[0].indexOf(m[1]);
    pushFont(m.index + valOffset, m[1]);
  }

  // B) "use <Font> font" / "<Font> typeface"
  const phraseRe =
    /\b(?:use|with|in)\s+([A-Z][A-Za-z0-9-]*(?:\s+[A-Z][A-Za-z0-9-]*){0,2})\s+(?:font|typeface)\b/g;
  for (const m of sourceText.matchAll(phraseRe)) {
    if (m.index === undefined || !m[1]) continue;
    const valOffset = m[0].indexOf(m[1]);
    pushFont(m.index + valOffset, m[1]);
  }

  // C) Structural typographic suffixes (catches thousands of fonts: "IBM Plex Sans", "Clash Display", "Helvetica Neue", etc.)
  const suffixRe = new RegExp(
    `\\b(?:(?:[A-Z][A-Za-z0-9-]*\\s+){0,2}${FONT_CLASSIFICATION_SUFFIX})(?:\\s+(?:Text|Pro|Display|Mono|Sans|Serif|Variable|VF))?\\b`,
    "g"
  );
  for (const m of sourceText.matchAll(suffixRe)) {
    if (m.index === undefined) continue;
    if (m[0].length < 3) continue;
    const normalized = normalizeFontCandidate(m[0]);
    if (!normalized) continue;
    if (
      !normalized.includes(" ") &&
      AMBIGUOUS_SINGLE_FONT_WORDS.has(normalized.toLowerCase())
    ) {
      const beforeClause =
        sourceText
          .slice(Math.max(0, m.index - 40), m.index)
          .split(/[.!?\n]/)
          .pop() ?? "";
      const afterClause =
        sourceText
          .slice(
            m.index + m[0].length,
            Math.min(sourceText.length, m.index + m[0].length + 40)
          )
          .split(/[.!?\n]/)[0] ?? "";
      if (!FONT_CONTEXT_RE.test(`${beforeClause} ${afterClause}`)) continue;
    }
    pushFont(m.index, m[0]);
  }

  // D) Font name followed directly by weight word + numeric weight, e.g. "Satoshi SemiBold (600)" or "Avenir Next Bold (700)"
  const weightPairRe = new RegExp(
    `\\b([A-Z][A-Za-z0-9-]*(?:\\s+[A-Z][A-Za-z0-9-]*){0,2})\\s+${FONT_WEIGHT_WORD}\\s*(?:\\(\\s*[1-9]00\\s*\\)|\\b\\d{2}px\\b)`,
    "g"
  );
  for (const m of sourceText.matchAll(weightPairRe)) {
    if (m.index === undefined || !m[1]) continue;
    const valOffset = m[0].indexOf(m[1]);
    pushFont(m.index + valOffset, m[1]);
  }

  // Deduplicate overlapping font spans (prefer longest match)
  fontCandidates.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return b.end - a.end;
  });
  const fonts: FontTokenMatch[] = [];
  let fCursor = 0;
  for (const f of fontCandidates) {
    if (f.start >= fCursor && f.end > f.start) {
      fonts.push(f);
      fCursor = f.end;
    }
  }

  // 3. UI component patterns
  const uiComponents = Array.from(
    new Set(
      Array.from(sourceText.matchAll(UI_COMPONENT_RE)).map((m) => m[0])
    )
  );

  const uniqueColors = Array.from(
    new Set(colors.map((c) => (c.raw.startsWith("#") ? c.raw.toUpperCase() : c.raw)))
  );
  const uniqueFonts = Array.from(new Set(fonts.map((f) => f.name)));

  return {
    colors,
    fonts,
    uniqueColors,
    uniqueFonts,
    uiComponents,
  };
}
