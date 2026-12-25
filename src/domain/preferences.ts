export type DefaultExportFormat = "whatsapp" | "email" | "markdown" | "jira";
export type ScopeProfile = "general" | "web_saas" | "mobile_app" | "ecommerce" | "brand_design";
export type ByokMode = "demo" | "gemini" | "adaption" | "groq" | "openrouter" | "openai";
export type ThinkingLevel = "low" | "medium" | "high";

export const SCOPE_PROFILE_LABELS: Record<ScopeProfile, string> = {
  general: "General Studio",
  web_saas: "Web & SaaS",
  mobile_app: "Mobile App",
  ecommerce: "E-Commerce",
  brand_design: "Brand & UI/UX",
};

export const THINKING_LEVELS: readonly ThinkingLevel[] = ["low", "medium", "high"] as const;

export const THINKING_LEVEL_LABELS: Record<ThinkingLevel, string> = {
  low: "Quick",
  medium: "Balanced",
  high: "Deep",
};

export const DEFAULT_THINKING_LEVEL: ThinkingLevel = "medium";

export interface ByokSettings {
  mode: ByokMode;
  apiKey: string;
  model: string;
  thinkingLevel: ThinkingLevel;
  persistInBrowser: boolean;
}

export interface ModelOption {
  id: string;
  label: string;
  strictJsonSchema: boolean;
  thinking: boolean;
  contextWindow?: string;
  supportsVision?: boolean;
  recommended?: boolean;
}

export interface ByokSelection {
  mode: ByokMode;
  model: string;
  thinkingLevel: ThinkingLevel;
}

export const DEFAULT_MODELS: Record<Exclude<ByokMode, "demo">, string[]> = {
  gemini: [
    "gemini-4-hydrogen",
    "gemini-helium",
    "gemini-4-neon",
    "gemini-4-carbon",
    "gemini-3.8-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
  ],
  adaption: [
    "qwen4-35b-a3b",
    "gemma-4-26b-a4b-it",
    "gemma-4-31b-it",
    "glm-5.3-flash",
    "nemotron-SEA-LION-v4.8-120b-a12b",
    "deepseek-v4.1-flash-1017",
    "qwen3.5-397b",
    "qwen-SEA-LION-v5-397b-a17b-plus",
  ],
  groq: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"],
  openrouter: ["google/gemini-2.0-flash-exp:free"],
  openai: ["gpt-4.1", "gpt-4.1-mini"],
};

export function supportsThinkingLevel(mode: ByokMode, model: string): boolean {
  const id = model.trim().toLowerCase();
  if (!id) return false;
  if (mode === "gemini") {
    return /gemini-(?:3\.[158]|[4-9]|hydrogen|helium|neon|carbon)/.test(id);
  }
  if (mode === "openai") {
    return /^(?:gpt-5|o[1-9])/.test(id);
  }
  if (mode === "groq") {
    return id.startsWith("openai/gpt-oss") || id.includes("qwen3");
  }
  if (mode === "openrouter") {
    return /thinking|reasoning|gpt-5|^o[1-9]|gemini-(?:2\.5|[3-9])/.test(id);
  }
  return false;
}

export function supportsStrictJsonSchema(mode: ByokMode, model: string): boolean {
  if (mode === "demo" || mode === "gemini") return true;
  if (mode === "adaption") return !model.trim().startsWith("stack:");
  const id = model.trim().toLowerCase();
  if (mode === "groq") return id.startsWith("openai/gpt-oss");
  if (mode === "openai") return /^(?:gpt-4o|gpt-4\.1|gpt-5|o[1-9])/.test(id);
  return /structured_outputs|response_format|prompt|json/.test(id);
}

export interface AppPreferences {
  defaultPiiMasking: boolean;
  autoSaveDrafts: boolean;
  defaultExportFormat: DefaultExportFormat;
  scopeProfile: ScopeProfile;
  customRiskTerms: string[];
  defaultCountryCode: string;
  emailSignature: string;
  slackWebhookUrl: string;
  discordWebhookUrl: string;
  customWebhookUrl: string;
}

export const DEFAULT_PREFERENCES: AppPreferences = {
  defaultPiiMasking: true,
  autoSaveDrafts: true,
  defaultExportFormat: "whatsapp",
  scopeProfile: "general",
  customRiskTerms: ["equity only", "exposure", "free sample", "quick fix"],
  defaultCountryCode: "91",
  emailSignature: "Best regards,",
  slackWebhookUrl: "",
  discordWebhookUrl: "",
  customWebhookUrl: "",
};

const STORAGE_PREFS_KEY = "briefready:prefs:v1";
const STORAGE_BYOK_SELECTION_KEY = "briefready:byok-selection:v1";

const VALID_EXPORT_FORMATS = new Set<DefaultExportFormat>([
  "whatsapp",
  "email",
  "markdown",
  "jira",
]);
const VALID_SCOPE_PROFILES = new Set<ScopeProfile>([
  "general",
  "web_saas",
  "mobile_app",
  "ecommerce",
  "brand_design",
]);
const VALID_BYOK_MODES = new Set<ByokMode>([
  "demo",
  "gemini",
  "adaption",
  "groq",
  "openrouter",
  "openai",
]);
const VALID_THINKING_LEVELS = new Set<ThinkingLevel>(THINKING_LEVELS);

function cloneDefaultPreferences(): AppPreferences {
  return {
    ...DEFAULT_PREFERENCES,
    customRiskTerms: [...DEFAULT_PREFERENCES.customRiskTerms],
  };
}

export function loadPreferences(): AppPreferences {
  const defaults = cloneDefaultPreferences();
  if (typeof window === "undefined") return defaults;
  try {
    const raw = localStorage.getItem(STORAGE_PREFS_KEY);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return defaults;
    }
    const rec = parsed as Record<string, unknown>;
    return {
      defaultPiiMasking:
        typeof rec.defaultPiiMasking === "boolean"
          ? rec.defaultPiiMasking
          : defaults.defaultPiiMasking,
      autoSaveDrafts:
        typeof rec.autoSaveDrafts === "boolean"
          ? rec.autoSaveDrafts
          : defaults.autoSaveDrafts,
      defaultExportFormat:
        typeof rec.defaultExportFormat === "string" &&
        VALID_EXPORT_FORMATS.has(rec.defaultExportFormat as DefaultExportFormat)
          ? (rec.defaultExportFormat as DefaultExportFormat)
          : defaults.defaultExportFormat,
      scopeProfile:
        typeof rec.scopeProfile === "string" &&
        VALID_SCOPE_PROFILES.has(rec.scopeProfile as ScopeProfile)
          ? (rec.scopeProfile as ScopeProfile)
          : defaults.scopeProfile,
      customRiskTerms: Array.isArray(rec.customRiskTerms)
        ? rec.customRiskTerms
            .filter((t): t is string => typeof t === "string")
            .map((t) => t.trim().slice(0, 80))
            .filter(Boolean)
            .slice(0, 50)
        : defaults.customRiskTerms,
      defaultCountryCode:
        typeof rec.defaultCountryCode === "string"
          ? rec.defaultCountryCode.replace(/\D/g, "").slice(0, 4)
          : defaults.defaultCountryCode,
      emailSignature:
        typeof rec.emailSignature === "string"
          ? rec.emailSignature.slice(0, 200)
          : defaults.emailSignature,
      slackWebhookUrl:
        typeof rec.slackWebhookUrl === "string"
          ? rec.slackWebhookUrl
          : defaults.slackWebhookUrl,
      discordWebhookUrl:
        typeof rec.discordWebhookUrl === "string"
          ? rec.discordWebhookUrl
          : defaults.discordWebhookUrl,
      customWebhookUrl:
        typeof rec.customWebhookUrl === "string"
          ? rec.customWebhookUrl
          : defaults.customWebhookUrl,
    };
  } catch {
    return defaults;
  }
}

export function savePreferences(prefs: AppPreferences): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadByokSelection(): ByokSelection | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_BYOK_SELECTION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const rec = parsed as Record<string, unknown>;
    const mode =
      typeof rec.mode === "string" && VALID_BYOK_MODES.has(rec.mode as ByokMode)
        ? (rec.mode as ByokMode)
        : "demo";
    const model =
      typeof rec.model === "string" && rec.model.trim().length > 0
        ? rec.model.trim().slice(0, 128)
        : mode === "demo"
          ? "gemini-4-hydrogen"
          : DEFAULT_MODELS[mode][0];
    const thinkingLevel =
      typeof rec.thinkingLevel === "string" &&
      VALID_THINKING_LEVELS.has(rec.thinkingLevel as ThinkingLevel)
        ? (rec.thinkingLevel as ThinkingLevel)
        : DEFAULT_THINKING_LEVEL;
    return { mode, model, thinkingLevel };
  } catch {
    return null;
  }
}

export function saveByokSelection(selection: ByokSelection): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_BYOK_SELECTION_KEY, JSON.stringify(selection));
  } catch {
    // Ignore storage quota errors
  }
}
