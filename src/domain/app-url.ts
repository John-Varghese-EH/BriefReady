function normalizeAppUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "/") return null;
  const stripped = trimmed
    .replace(/^(?:https?:\/\/)+/i, "")
    .replace(/\/+$/, "");
  if (!stripped || stripped.startsWith("/")) return null;
  const protocol = /^http:\/\//i.test(trimmed) ? "http://" : "https://";
  try {
    const parsed = new URL(`${protocol}${stripped}`);
    if (
      (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
      !parsed.hostname ||
      parsed.hostname.includes(":")
    ) {
      return null;
    }
    const path = parsed.pathname.replace(/\/+$/, "");
    return `${parsed.origin}${path}`;
  } catch {
    return null;
  }
}

export function getAppUrl(): string {
  const configured = normalizeAppUrl(process.env.NEXT_PUBLIC_APP_URL ?? "");
  if (configured) return configured;

  const vercelProd = normalizeAppUrl(
    process.env.VERCEL_PROJECT_PRODUCTION_URL ?? ""
  );
  if (vercelProd) return vercelProd;

  const vercelUrl = normalizeAppUrl(process.env.VERCEL_URL ?? "");
  if (vercelUrl) return vercelUrl;

  return "https://briefready.zekoylabs.cv";
}
