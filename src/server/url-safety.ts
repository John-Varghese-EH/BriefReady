import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

function parseIpv4Parts(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
  ) {
    return null;
  }
  return [parts[0], parts[1], parts[2], parts[3]];
}

function isPrivateIpv4Parts(a: number, b: number): boolean {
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

/**
 * Parses any canonical or compressed IPv6 literal (including embedded IPv4
 * dotted-quad suffixes) into 8 16-bit integer groups. Returns null if invalid.
 */
function parseIpv6Groups(raw: string): number[] | null {
  let working = raw;
  const lastColon = working.lastIndexOf(":");
  if (lastColon !== -1 && working.slice(lastColon + 1).includes(".")) {
    const v4 = parseIpv4Parts(working.slice(lastColon + 1));
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    working = `${working.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const doubleColonParts = working.split("::");
  if (doubleColonParts.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(":");
    const nums: number[] = [];
    for (const tok of tokens) {
      if (!/^[0-9a-f]{1,4}$/i.test(tok)) return null;
      nums.push(Number.parseInt(tok, 16));
    }
    return nums;
  };

  if (doubleColonParts.length === 1) {
    const groups = parseSide(doubleColonParts[0]);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseSide(doubleColonParts[0]);
  const right = parseSide(doubleColonParts[1]);
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;

  return [...left, ...Array<number>(missing).fill(0), ...right];
}

function isPrivateEmbeddedIpv4FromGroups(g6: number, g7: number): boolean {
  const a = (g6 >> 8) & 0xff;
  const b = g6 & 0xff;
  const c = (g7 >> 8) & 0xff;
  const d = g7 & 0xff;
  if (a < 0 || b < 0 || c < 0 || d < 0) return true;
  return isPrivateIpv4Parts(a, b);
}

export function isPrivateIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, "").toLowerCase();
  const zoneIdx = ip.indexOf("%");
  const cleanIp = zoneIdx === -1 ? ip : ip.slice(0, zoneIdx);

  const version = isIP(cleanIp);
  if (version === 4) {
    const parts = parseIpv4Parts(cleanIp);
    if (!parts) return true;
    return isPrivateIpv4Parts(parts[0], parts[1]);
  }

  if (version === 6) {
    const g = parseIpv6Groups(cleanIp);
    if (!g) return true;

    const allZero = g.every((x) => x === 0);
    if (allZero) return true; // ::
    const isLoopback =
      g[0] === 0 &&
      g[1] === 0 &&
      g[2] === 0 &&
      g[3] === 0 &&
      g[4] === 0 &&
      g[5] === 0 &&
      g[6] === 0 &&
      g[7] === 1;
    if (isLoopback) return true; // ::1

    // IPv4-mapped ::ffff:0:0/96 (handles both ::ffff:127.0.0.1 and ::ffff:7f00:1)
    if (
      g[0] === 0 &&
      g[1] === 0 &&
      g[2] === 0 &&
      g[3] === 0 &&
      g[4] === 0 &&
      g[5] === 0xffff
    ) {
      return isPrivateEmbeddedIpv4FromGroups(g[6], g[7]);
    }

    // IPv4-compatible ::/96 and IPv4-translated ::ffff:0:0:0/96
    if (
      g[0] === 0 &&
      g[1] === 0 &&
      g[2] === 0 &&
      g[3] === 0 &&
      (g[4] === 0 || g[4] === 0xffff) &&
      g[5] === 0
    ) {
      return isPrivateEmbeddedIpv4FromGroups(g[6], g[7]);
    }

    // NAT64 well-known prefix 64:ff9b::/96 and local-use 64:ff9b:1::/48
    if (g[0] === 0x0064 && g[1] === 0xff9b) {
      if (g[2] === 0x0001) return true;
      if (g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
        return isPrivateEmbeddedIpv4FromGroups(g[6], g[7]);
      }
    }

    // 6to4 2002::/16 (embeds IPv4 in g[1], g[2])
    if (g[0] === 0x2002) {
      return isPrivateEmbeddedIpv4FromGroups(g[1], g[2]);
    }

    // Discard-only 100::/64
    if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true;
    // Teredo 2001::/32 & Documentation 2001:db8::/32
    if (g[0] === 0x2001 && (g[1] === 0x0000 || g[1] === 0x0db8)) return true;
    // ULA fc00::/7
    if ((g[0] & 0xfe00) === 0xfc00) return true;
    // Link-local fe80::/10 & deprecated site-local fec0::/10
    if ((g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0) return true;
    // Multicast ff00::/8
    if ((g[0] & 0xff00) === 0xff00) return true;

    return false;
  }

  // Fail closed on any unrecognized IP literal
  return true;
}

function normalizeHost(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");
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

  const host = normalizeHost(parsed.hostname);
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

export interface VerifiedPublicHttpsTarget {
  url: URL;
  hostname: string;
  address: string;
  family: 4 | 6;
}

/**
 * Resolves DNS once and verifies EVERY returned IP address is public, returning
 * a pinned IP address so callers can connect without TOCTOU DNS rebinding.
 */
export async function resolveAndPinPublicHttpsUrl(
  rawUrl: string
): Promise<VerifiedPublicHttpsTarget | null> {
  if (!isSafePublicHttpsUrl(rawUrl)) return null;

  const parsed = new URL(rawUrl);
  const host = normalizeHost(parsed.hostname);
  const ipVersion = isIP(host);

  if (ipVersion === 4 || ipVersion === 6) {
    if (isPrivateIpAddress(host)) return null;
    return {
      url: parsed,
      hostname: host,
      address: host,
      family: ipVersion,
    };
  }

  try {
    const records = await lookup(host, { all: true });
    if (records.length === 0) return null;
    if (!records.every((rec) => !isPrivateIpAddress(rec.address))) {
      return null;
    }
    const primary = records[0];
    const family = primary.family === 6 ? 6 : 4;
    return {
      url: parsed,
      hostname: host,
      address: primary.address,
      family,
    };
  } catch {
    return null;
  }
}

export function isBlockedIp(rawIp: string): boolean {
  return isPrivateIpAddress(rawIp);
}

export async function resolveAndVerifyPublicHttpsUrl(
  rawUrl: string
): Promise<boolean> {
  return (await resolveAndPinPublicHttpsUrl(rawUrl)) !== null;
}
