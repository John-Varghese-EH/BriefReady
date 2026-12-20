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

export function loadPreferences(): AppPreferences {
  if (typeof window === "undefined") return DEFAULT_PREFERENCES;
  try {
    const raw = localStorage.getItem(STORAGE_PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    return { ...DEFAULT_PREFERENCES, ...(JSON.parse(raw) as Partial<AppPreferences>) };
  } catch {
    return DEFAULT_PREFERENCES;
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
