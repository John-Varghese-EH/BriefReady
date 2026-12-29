import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const LIVE_URL = (process.env.LIVE_URL || "https://briefready.zekoylabs.cv").replace(/\/+$/, "");
const REDIRECT_SOURCE_URL = "https://readybrief.vercel.app/";
const LOCAL_ZIP_PATH = path.resolve(process.cwd(), "public/downloads/briefready-extension.zip");
const SECRET_PATTERNS = [/AIza[0-9A-Za-z_-]{6,}/, /pt_live_[0-9A-Za-z_-]{6,}/, /gsk_[0-9A-Za-z_-]{6,}/, /sk-[0-9A-Za-z_-]{6,}/, /upstash/i];

const results = [];

function record(pass, label, detail) {
  results.push({ pass, label, detail });
  const status = pass ? "PASS" : "FAIL";
  console.log(`${status} | ${label}: ${detail}`);
}

function extractNonce(csp) {
  if (!csp) return null;
  const match = csp.match(/'nonce-([^']+)'/);
  return match ? match[1] : null;
}

function hasOnlyBooleanProviders(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return false;
  const entries = Object.entries(obj);
  if (entries.length === 0) return false;
  return entries.every(([, val]) => typeof val === "boolean");
}

function containsSecretPrefix(text) {
  return SECRET_PATTERNS.some((pattern) => pattern.test(text));
}

async function main() {
  console.log(`=== BriefReady Live Production Probe (${LIVE_URL}) ===`);

  // 1. Canonical redirect & TLS check
  try {
    const res = await fetch(REDIRECT_SOURCE_URL, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });
    const location = res.headers.get("location") || "";
    const okStatus = res.status === 308 || res.status === 301;
    const okLocation =
      location === `${LIVE_URL}/` || location === LIVE_URL || location.startsWith(`${LIVE_URL}/`);
    record(okStatus && okLocation, "Canonical Redirect", `status=${res.status}, location=${location || "(none)"}`);
  } catch (err) {
    record(false, "Canonical Redirect", err instanceof Error ? err.message : String(err));
  }

  // 2. Nonce rotation on /workspace
  try {
    const r1 = await fetch(`${LIVE_URL}/workspace`, {
      method: "GET",
      headers: { "Cache-Control": "no-cache" },
      signal: AbortSignal.timeout(15_000),
    });
    const r2 = await fetch(`${LIVE_URL}/workspace`, {
      method: "GET",
      headers: { "Cache-Control": "no-cache" },
      signal: AbortSignal.timeout(15_000),
    });
    const n1 = extractNonce(r1.headers.get("content-security-policy"));
    const n2 = extractNonce(r2.headers.get("content-security-policy"));
    const ok = r1.status === 200 && r2.status === 200 && Boolean(n1) && Boolean(n2) && n1 !== n2;
    record(
      ok,
      "Security Headers & Nonce Rotation",
      `statuses=${r1.status}/${r2.status}, nonce1=${n1 ? n1.slice(0, 8) + "..." : "missing"}, nonce2=${n2 ? n2.slice(0, 8) + "..." : "missing"}, rotated=${n1 !== n2}`
    );
  } catch (err) {
    record(false, "Security Headers & Nonce Rotation", err instanceof Error ? err.message : String(err));
  }

  // 3. /api/health check
  try {
    const res = await fetch(`${LIVE_URL}/api/health`, {
      method: "GET",
      signal: AbortSignal.timeout(15_000),
    });
    const cacheControl = res.headers.get("cache-control") || "";
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    const okCache = cacheControl.toLowerCase().includes("no-store");
    const okStatusField = json && json.status === "ok";
    const okProviders = json && hasOnlyBooleanProviders(json.providers);
    const okSecrets = !containsSecretPrefix(text);
    const ok = res.status === 200 && okCache && Boolean(okStatusField) && Boolean(okProviders) && okSecrets;
    record(
      ok,
      "Live /api/health",
      `status=${res.status}, cacheControl=${cacheControl || "(none)"}, statusField=${json?.status}, booleanProviders=${okProviders}, secretFree=${okSecrets}`
    );
  } catch (err) {
    record(false, "Live /api/health", err instanceof Error ? err.message : String(err));
  }

  // 4. Live /api/analyze Hinglish/English sample
  try {
    const sampleMessage =
      "Hi bhai, hume ek modern dynamic website chahiye bakery ke liye ASAP. Budget around Rs 25,000, Razorpay checkout aur booking alerts bhi chahiye. Next 3 days me live ho sakta hai kya?";
    const started = Date.now();
    const res = await fetch(`${LIVE_URL}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: sampleMessage }),
      signal: AbortSignal.timeout(30_000),
    });
    const elapsed = Date.now() - started;
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    const hasBriefShape = Boolean(
      json &&
        typeof json === "object" &&
        (json.brief || json.extraction || json.mode || json.readinessScore !== undefined)
    );
    const telemetry = json?.telemetry || {};
    const providerUsed = telemetry.providerUsed ?? json?.providerUsed ?? json?.mode ?? "unknown";
    const modelUsed = telemetry.modelUsed ?? json?.modelUsed ?? "n/a";
    const latencyMs = telemetry.latencyMs ?? elapsed;
    const failoverHops = telemetry.failoverHops ?? 0;
    record(
      res.status === 200 && hasBriefShape,
      "Live /api/analyze",
      `status=${res.status}, mode=${json?.mode ?? "n/a"}, providerUsed=${providerUsed}, modelUsed=${modelUsed}, latencyMs=${latencyMs}, failoverHops=${failoverHops}`
    );
  } catch (err) {
    record(false, "Live /api/analyze", err instanceof Error ? err.message : String(err));
  }

  // 5. Live /api/webhook SSRF blocks
  const ssrfTargets = [
    "https://169.254.169.254/latest/meta-data/",
    "https://[::ffff:127.0.0.1]/",
  ];
  for (const target of ssrfTargets) {
    try {
      const res = await fetch(`${LIVE_URL}/api/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: target, payload: { test: true } }),
        signal: AbortSignal.timeout(15_000),
      });
      const ok = res.status === 400 || res.status === 403;
      record(ok, `SSRF Block (${target})`, `status=${res.status}`);
    } catch (err) {
      record(false, `SSRF Block (${target})`, err instanceof Error ? err.message : String(err));
    }
  }

  // 6. Live /api/transcribe magic-byte rejection
  try {
    const form = new FormData();
    const fakeMp3 = new Blob(["<html>bad</html>"], { type: "audio/mpeg" });
    form.append("file", fakeMp3, "spoofed.mp3");
    const res = await fetch(`${LIVE_URL}/api/transcribe`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
    record(res.status === 415, "Transcribe Magic-Byte Gate", `status=${res.status} (expected 415)`);
  } catch (err) {
    record(false, "Transcribe Magic-Byte Gate", err instanceof Error ? err.message : String(err));
  }

  // 7. Live extension ZIP SHA-256 parity
  try {
    const localBytes = fs.readFileSync(LOCAL_ZIP_PATH);
    const localHash = crypto.createHash("sha256").update(localBytes).digest("hex");
    const res = await fetch(`${LIVE_URL}/downloads/briefready-extension.zip`, {
      method: "GET",
      signal: AbortSignal.timeout(20_000),
    });
    const remoteBytes = Buffer.from(await res.arrayBuffer());
    const remoteHash = crypto.createHash("sha256").update(remoteBytes).digest("hex");
    const ok = res.status === 200 && remoteHash === localHash;
    record(
      ok,
      "Extension ZIP SHA-256 Parity",
      `status=${res.status}, localBytes=${localBytes.length}, remoteBytes=${remoteBytes.length}, match=${remoteHash === localHash}, sha256=${remoteHash}`
    );
  } catch (err) {
    record(false, "Extension ZIP SHA-256 Parity", err instanceof Error ? err.message : String(err));
  }

  const failed = results.filter((r) => !r.pass);
  if (failed.length > 0) {
    console.error(`\n${failed.length} of ${results.length} live checks FAILED.`);
    process.exit(1);
  }
  console.log(`\nALL ${results.length} LIVE PRODUCTION CHECKS PASSED`);
}

main();
