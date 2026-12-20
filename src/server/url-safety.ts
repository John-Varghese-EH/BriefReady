import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export function isPrivateIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, "").toLowerCase();
  const zoneIdx = ip.indexOf("%");
  const cleanIp = zoneIdx === -1 ? ip : ip.slice(0, zoneIdx);

  if (cleanIp.startsWith("::ffff:")) {
    const mappedV4 = cleanIp.slice("::ffff:".length);
    if (isIP(mappedV4) === 4) {
      return isPrivateIpAddress(mappedV4);
    }
  }

  const version = isIP(cleanIp);
  if (version === 4) {
    const parts = cleanIp.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 169 && b === 254) return true; // Link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (version === 6) {
    if (cleanIp === "::" || cleanIp === "::1") return true;
    if (cleanIp.startsWith("fc") || cleanIp.startsWith("fd")) return true; // ULA fc00::/7
    if (
      cleanIp.startsWith("fe8") ||
      cleanIp.startsWith("fe9") ||
      cleanIp.startsWith("fea") ||
      cleanIp.startsWith("feb")
    ) {
      return true; // Link-local fe80::/10
    }
    if (cleanIp.startsWith("ff")) return true; // Multicast
    return false;
  }

  return false;
}

export function isSafePublicHttpsUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return false;

  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".arpa")
  ) {
    return false;
  }

  if (isIP(host) !== 0 && isPrivateIpAddress(host)) {
    return false;
  }

  return true;
}

export async function resolveAndVerifyPublicHttpsUrl(
  rawUrl: string
): Promise<boolean> {
  if (!isSafePublicHttpsUrl(rawUrl)) return false;

  const parsed = new URL(rawUrl);
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (isIP(host) !== 0) {
    return !isPrivateIpAddress(host);
  }

  try {
    const records = await lookup(host, { all: true });
    if (records.length === 0) return false;
    return records.every((rec) => !isPrivateIpAddress(rec.address));
  } catch {
    return false;
  }
}
