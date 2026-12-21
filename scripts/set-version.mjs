import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const shouldPack = args.includes("--pack");
const positional = args.filter((arg) => !arg.startsWith("--"));

const rawInput =
  positional[0] ||
  process.env.RELEASE_VERSION ||
  process.env.GITHUB_REF_NAME ||
  "";

function normalizeVersion(input) {
  const cleaned = input.trim().replace(/^ext-v/i, "").replace(/^v/i, "");
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(cleaned)) {
    throw new Error(
      `Invalid version "${input}". Expected semver like 1.4.2, v1.4.2, or ext-v1.4.2.`
    );
  }
  return cleaned;
}

if (!rawInput) {
  console.error("Usage: node scripts/set-version.mjs <version|tag> [--pack]");
  process.exit(1);
}

const version = normalizeVersion(rawInput);
const manifestVersion = version.split("-")[0];
const rootDir = process.cwd();

function updateJsonFile(relPath, updater) {
  const fullPath = path.join(rootDir, relPath);
  if (!fs.existsSync(fullPath)) return false;
  const parsed = JSON.parse(fs.readFileSync(fullPath, "utf8"));
  updater(parsed);
  fs.writeFileSync(fullPath, `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
  return true;
}

const updated = [];

if (
  updateJsonFile("package.json", (pkg) => {
    pkg.version = version;
  })
) {
  updated.push("package.json");
}

if (
  updateJsonFile("package-lock.json", (lock) => {
    lock.version = version;
    if (lock.packages && lock.packages[""]) {
      lock.packages[""].version = version;
    }
  })
) {
  updated.push("package-lock.json");
}

if (
  updateJsonFile("extension/manifest.json", (manifest) => {
    // Chrome/Edge/Firefox MV3 manifests require numeric X.Y.Z versions.
    manifest.version = manifestVersion;
  })
) {
  updated.push("extension/manifest.json");
}

console.log(`Updated version to ${version} (extension manifest: ${manifestVersion}) in: ${updated.join(", ")}`);

if (shouldPack) {
  execFileSync(process.execPath, [path.join(rootDir, "scripts", "pack-extension.mjs")], {
    cwd: rootDir,
    stdio: "inherit",
  });
}
