const TARGET_URL = (process.env.TARGET_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");

function assert(condition, message) {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
  console.log(`PASS: ${message}`);
}

function extractNonce(csp) {
  if (!csp) return null;
  const match = /'nonce-([^']+)'/.exec(csp);
  return match ? match[1] : null;
}

async function main() {
  console.log(`Running production smoke verification against ${TARGET_URL}`);

  // 1. Security & Header Checks
  const home1 = await fetch(`${TARGET_URL}/`);
  const home2 = await fetch(`${TARGET_URL}/`);
  assert(home1.status === 200, "GET / returns 200");
  const nonce1 = extractNonce(home1.headers.get("content-security-policy"));
  const nonce2 = extractNonce(home2.headers.get("content-security-policy"));
  assert(Boolean(nonce1 && nonce2), "GET / returns CSP nonce");
  assert(nonce1 !== nonce2, "Consecutive requests generate distinct CSP nonces");
  assert(Boolean(home1.headers.get("permissions-policy")), "GET / includes Permissions-Policy");

  const ws = await fetch(`${TARGET_URL}/workspace`);
  assert(ws.status === 200, "GET /workspace returns 200");
  assert(Boolean(extractNonce(ws.headers.get("content-security-policy"))), "GET /workspace returns CSP nonce");

  const health = await fetch(`${TARGET_URL}/api/health`);
  assert(health.status === 200, "GET /api/health returns 200");
  assert(
    (health.headers.get("cache-control") || "").includes("no-store"),
    "GET /api/health sets Cache-Control: no-store"
  );
  const healthText = await health.text();
  assert(!/AIza|pt_live_|gsk_|sk-/.test(healthText), "GET /api/health leaks no key prefixes");
  const healthJson = JSON.parse(healthText);
  assert(healthJson.status === "ok", "GET /api/health status is ok");
  assert(typeof healthJson.providers?.gemini === "boolean", "GET /api/health exposes boolean gemini flag");
  assert(typeof healthJson.providers?.adaption === "boolean", "GET /api/health exposes boolean adaption flag");
  assert(typeof healthJson.providers?.groq === "boolean", "GET /api/health exposes boolean groq flag");
  assert(typeof healthJson.providers?.openrouter === "boolean", "GET /api/health exposes boolean openrouter flag");
  assert(typeof healthJson.redisCircuitBreaker === "boolean", "GET /api/health exposes boolean redisCircuitBreaker flag");
  assert(healthJson.offlineEngine === true, "GET /api/health reports offlineEngine: true");
  assert(healthJson.zeroPersistence === true, "GET /api/health reports zeroPersistence: true");

  const modelsRes = await fetch(`${TARGET_URL}/api/models`, { method: "POST" });
  assert(
    (modelsRes.headers.get("cache-control") || "").includes("no-store"),
    "POST /api/models sets Cache-Control: no-store"
  );

  // 2. SSRF Checks on /api/webhook
  const ssrfTargets = [
    "http://127.0.0.1/test",
    "https://169.254.169.254/latest/meta-data/",
    "https://[::ffff:127.0.0.1]/admin",
  ];
  for (const webhookUrl of ssrfTargets) {
    const res = await fetch(`${TARGET_URL}/api/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        webhookUrl,
        provider: "custom",
        projectTitle: "SSRF Check",
        summary: "Blocked target verification",
        readinessScore: 50,
        providerLabel: "Instant Scan",
        p0Questions: [],
        contradictions: [],
        markdownBrief: "# SSRF",
      }),
    });
    assert(
      res.status === 400 || res.status === 403 || res.status === 429,
      `POST /api/webhook blocks ${webhookUrl} (HTTP ${res.status})`
    );
  }

  // 3. Audio Magic-Byte Abuse Check on /api/transcribe
  const fakeAudioForm = new FormData();
  fakeAudioForm.append(
    "file",
    new File(["<html><script>alert(1)</script></html>"], "fake.mp3", {
      type: "audio/mpeg",
    })
  );
  const transcribeRes = await fetch(`${TARGET_URL}/api/transcribe`, {
    method: "POST",
    headers: {
      "x-byok-provider": "groq",
      "x-byok-key": "gsk_fake_test_key_for_magic_byte_check",
    },
    body: fakeAudioForm,
  });
  assert(
    transcribeRes.status === 415 || transcribeRes.status === 429,
    `POST /api/transcribe rejects spoofed HTML .mp3 (HTTP ${transcribeRes.status})`
  );

  // 4. End-to-End Audit & Zero-Key-Leak Check on /api/analyze
  const analyzeRes = await fetch(`${TARGET_URL}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: "Bhai ek clean Swiggy jaisa website chahiye kal tak, budget motamoti 25000 rupees, Razorpay checkout and admin panel included.",
    }),
  });
  assert(analyzeRes.status === 200, "POST /api/analyze returns HTTP 200 (never 500)");
  const analyzeJson = await analyzeRes.json();
  assert(
    analyzeJson.mode === "ai_verified" || analyzeJson.mode === "offline_deterministic",
    `POST /api/analyze returns valid mode (${analyzeJson.mode})`
  );
  assert(Array.isArray(analyzeJson.items), "POST /api/analyze returns items array");

  const fakeByokSecret = "pt_live_fake_secret_999";
  const byokRes = await fetch(`${TARGET_URL}/api/analyze`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-byok-provider": "adaption",
      "x-byok-key": fakeByokSecret,
    },
    body: JSON.stringify({ text: "Need a 3-page landing site by 20 March 2027." }),
  });
  const byokBody = await byokRes.text();
  assert(
    byokRes.status === 400 || byokRes.status === 401 || byokRes.status === 403 || byokRes.status === 429 || byokRes.status === 200,
    `POST /api/analyze with fake BYOK returns controlled status (HTTP ${byokRes.status})`
  );
  assert(!byokBody.includes(fakeByokSecret), "POST /api/analyze never echoes BYOK API key");

  console.log("ALL PRODUCTION SMOKE CHECKS PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
