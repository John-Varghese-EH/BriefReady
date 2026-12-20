export type DefaultExportFormat = "whatsapp" | "email" | "markdown" | "jira";
export type ScopeProfile = "general" | "web_saas" | "mobile_app" | "ecommerce" | "brand_design";
export type ByokMode = "demo" | "gemini" | "groq" | "openrouter";

export const SCOPE_PROFILE_LABELS: Record<ScopeProfile, string> = {
  general: "General Studio",
  web_saas: "Web & SaaS",
  mobile_app: "Mobile App",
  ecommerce: "E-Commerce",
  brand_design: "Brand & UI/UX",
};

export interface ByokSettings {
  mode: ByokMode;
  apiKey: string;
  model: string;
  persistInBrowser: boolean;
}

export const DEFAULT_MODELS: Record<Exclude<ByokMode, "demo">, string[]> = {
  gemini: [
    "gemini-helium",
    "gemini-4-hydrogen",
    "gemini-4-neon",
    "gemini-4-carbon",
    "gemini-3.8-flash",
    "gemini-3.5-flash-lite",
  ],
  groq: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"],
  openrouter: ["google/gemini-2.0-flash-exp:free"],
};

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
