import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
let failures = 0;

function record(ok, label, detail) {
  if (ok) {
    console.log(`PASS | ${label}: ${detail}`);
  } else {
    failures += 1;
    console.error(`FAIL | ${label}: ${detail}`);
  }
}

function compareSemverGte(actual, target) {
  const a = actual.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const t = target.split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    if (a[i] > t[i]) return true;
    if (a[i] < t[i]) return false;
  }
  return true;
}

function main() {
  console.log("=== BriefReady Submission Truth Audit ===");

  // 1. Installed Next.js version (>= 16.5.2)
  const nextPkg = JSON.parse(
    fs.readFileSync(
      path.join(rootDir, "node_modules", "next", "package.json"),
      "utf8"
    )
  );
  record(
    compareSemverGte(nextPkg.version, "16.5.2"),
    "Next.js Security Version",
    `${nextPkg.version} (>= 16.5.2 required)`
  );

  // 2. Vitest full run
  const testOut = execSync("npm test", { encoding: "utf8", stdio: "pipe" });
  const suitesMatch = /Test Files\s+(\d+)\s+passed\s+\((\d+)\)/.exec(testOut);
  const testsMatch = /Tests\s+(\d+)\s+passed\s+\((\d+)\)/.exec(testOut);
  record(
    Boolean(suitesMatch && testsMatch && suitesMatch[1] === suitesMatch[2] && testsMatch[1] === testsMatch[2]),
    "Vitest Test Suite",
    testsMatch && suitesMatch
      ? `${testsMatch[1]}/${testsMatch[2]} tests across ${suitesMatch[1]}/${suitesMatch[2]} suites`
      : "could not parse test output"
  );

  // 3. 52-case Adversarial & Hinglish Benchmark
  const benchOut = execSync("npm run benchmark", { encoding: "utf8", stdio: "pipe" });
  const benchMatch = /Tests\s+(\d+)\s+passed\s+\((\d+)\)/.exec(benchOut);
  record(
    Boolean(benchMatch && benchMatch[1] === "52" && benchMatch[2] === "52"),
    "Adversarial & Hinglish Benchmark",
    benchMatch ? `${benchMatch[1]}/${benchMatch[2]} passed` : "could not parse benchmark output"
  );

  // 4. Deterministic extension archive + SHA-256
  const zipPath = path.join(rootDir, "public", "downloads", "briefready-extension.zip");
  if (fs.existsSync(zipPath)) {
    const zipBytes = fs.readFileSync(zipPath);
    const sha = createHash("sha256").update(zipBytes).digest("hex");
    record(true, "Extension ZIP Archive", `${zipBytes.length} bytes, SHA-256 ${sha}`);
  } else {
    record(false, "Extension ZIP Archive", "missing public/downloads/briefready-extension.zip");
  }

  // 5. Canonical origin redirect & references
  const nextConfig = fs.readFileSync(path.join(rootDir, "next.config.ts"), "utf8");
  const sidepanelJs = fs.readFileSync(path.join(rootDir, "extension", "sidepanel.js"), "utf8");
  const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
  record(
    nextConfig.includes("readybrief.vercel.app") &&
      nextConfig.includes("https://briefready.zekoylabs.cv/:path*") &&
      sidepanelJs.includes("https://briefready.zekoylabs.cv/workspace") &&
      readme.includes("https://briefready.zekoylabs.cv"),
    "Canonical Origin Unification",
    "readybrief.vercel.app 308 -> https://briefready.zekoylabs.cv"
  );

  // 6. All 3 Round 2 commitments present in code
  const hasDomainBundle = fs.existsSync(path.join(rootDir, "extension", "domain-bundle.js"));
  const hasRedactionModal = fs.existsSync(path.join(rootDir, "src", "components", "ScreenshotRedactionModal.tsx"));
  const shareLink = fs.readFileSync(path.join(rootDir, "src", "domain", "share-link.ts"), "utf8");
  const hasClientReply = shareLink.includes("#brief-reply=") && shareLink.includes("mergeClientRepliesIntoBrief");
  record(
    hasDomainBundle && hasRedactionModal && hasClientReply,
    "Round 2 Commitments in Code",
    `bundle=${hasDomainBundle}, redaction=${hasRedactionModal}, clientReply=${hasClientReply}`
  );

  // 7. Tracked secret scan
  const trackedFiles = execSync("git ls-files", { encoding: "utf8" })
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const trackedEnv = trackedFiles.filter((f) => /^\.env(\.local|$)/.test(f));
  const secretHits = [];
  for (const rel of trackedFiles) {
    if (rel.startsWith("tests/")) continue;
    const full = path.join(rootDir, rel);
    if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) continue;
    const ext = path.extname(rel).toLowerCase();
    if ([".png", ".jpg", ".jpeg", ".webp", ".zip", ".ico", ".pdf", ".woff2"].includes(ext)) continue;
    const content = fs.readFileSync(full, "utf8");
    if (/AIza[0-9A-Za-z_-]{20,}|pt_live_[0-9A-Za-z._-]{12,}|gsk_[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{20,}/.test(content)) {
      secretHits.push(rel);
    }
  }
  record(
    trackedEnv.length === 0 && secretHits.length === 0,
    "Tracked Secret Scan",
    `trackedEnv=${trackedEnv.length}, secretHits=${secretHits.length}`
  );

  if (failures > 0) {
    console.error(`Audit failed with ${failures} failing check(s).`);
    process.exit(1);
  }
  console.log("ALL SUBMISSION TRUTH CHECKS PASSED");
}

main();
