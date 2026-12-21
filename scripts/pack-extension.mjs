import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";

// Fixed UTC timestamp ensures identical ZIP header bytes across every timezone and OS.
const FIXED_ZIP_DATE = new Date("2026-01-01T00:00:00.000Z");
const TEXT_EXTENSIONS = new Set([".js", ".json", ".html", ".css", ".md", ".svg"]);

const rootDir = process.cwd();
const extensionDir = path.join(rootDir, "extension");
const defaultChromiumZipPath = path.join(
  rootDir,
  "public",
  "downloads",
  "briefready-extension.zip"
);
const defaultFirefoxZipPath = path.join(
  rootDir,
  "public",
  "downloads",
  "briefready-extension-firefox.zip"
);

function compareCodeUnits(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function collectFiles(dir, baseDir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name === ".DS_Store" || entry.name === "Thumbs.db") continue;
    if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(fullPath, baseDir));
    } else if (entry.isFile()) {
      const relPosix = path
        .relative(baseDir, fullPath)
        .split(path.sep)
        .join("/");
      files.push({ fullPath, relPosix });
    }
  }
  return files.sort((a, b) => compareCodeUnits(a.relPosix, b.relPosix));
}

function transformManifestForTarget(rawJson, target) {
  const manifest = JSON.parse(rawJson);
  if (target === "firefox") {
    delete manifest.minimum_chrome_version;
    delete manifest.side_panel;
    if (Array.isArray(manifest.permissions)) {
      manifest.permissions = manifest.permissions.filter((p) => p !== "sidePanel");
    }
    manifest.background = { scripts: ["background.js"] };
    if (!manifest.sidebar_action) {
      manifest.sidebar_action = {
        default_panel: "sidepanel.html",
        default_title: "BriefReady",
        default_icon: manifest.icons,
      };
    }
    manifest.browser_specific_settings = {
      gecko: {
        id: "briefready@zekoylabs.cv",
        strict_min_version: "121.0",
        data_collection_permissions: { required: ["none"] },
      },
    };
  } else {
    delete manifest.sidebar_action;
    delete manifest.browser_specific_settings;
    manifest.background = { service_worker: "background.js" };
  }
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

function readNormalizedEntryData(fullPath, relPosix, target) {
  const raw = fs.readFileSync(fullPath);
  const ext = path.extname(fullPath).toLowerCase();
  if (!TEXT_EXTENSIONS.has(ext)) return raw;
  const normalizedLf = raw.toString("utf8").replace(/\r\n/g, "\n");
  if (relPosix === "manifest.json" && (target === "chromium" || target === "firefox")) {
    return Buffer.from(transformManifestForTarget(normalizedLf, target), "utf8");
  }
  return Buffer.from(normalizedLf, "utf8");
}

export async function packExtension(
  outputPath = defaultChromiumZipPath,
  options = {}
) {
  const target = options.target === "firefox" ? "firefox" : "chromium";
  const zip = new JSZip();
  const files = collectFiles(extensionDir, extensionDir);
  const dirs = new Set();

  for (const file of files) {
    const parts = file.relPosix.split("/");
    for (let i = 1; i < parts.length; i += 1) {
      dirs.add(`${parts.slice(0, i).join("/")}/`);
    }
  }

  for (const dirPath of Array.from(dirs).sort(compareCodeUnits)) {
    zip.folder(dirPath);
    const dirObj = zip.files[dirPath];
    if (dirObj) {
      dirObj.date = FIXED_ZIP_DATE;
      dirObj.unixPermissions = 0o755;
    }
  }

  for (const file of files) {
    const data = readNormalizedEntryData(file.fullPath, file.relPosix, target);
    zip.file(file.relPosix, data, {
      date: FIXED_ZIP_DATE,
      unixPermissions: 0o644,
    });
  }

  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 9 },
    platform: "UNIX",
  });
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, buffer);
  return { count: files.length, byteLength: buffer.byteLength, outputPath, target };
}

export const packExtensionZip = packExtension;

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

if (isDirectRun) {
  const args = process.argv.slice(2);
  const firefoxFlag = args.includes("--firefox");
  const positional = args.filter((a) => !a.startsWith("--"));

  const run = async () => {
    if (positional.length > 0) {
      const target = firefoxFlag ? "firefox" : "chromium";
      const res = await packExtension(path.resolve(positional[0]), { target });
      console.log(
        `Packed ${res.count} ${target} files into ${path.relative(rootDir, res.outputPath)} (${res.byteLength} bytes)`
      );
      return;
    }
    const cr = await packExtension(defaultChromiumZipPath, { target: "chromium" });
    const ff = await packExtension(defaultFirefoxZipPath, { target: "firefox" });
    console.log(
      `Packed ${cr.count} chromium files into ${path.relative(rootDir, cr.outputPath)} (${cr.byteLength} bytes)`
    );
    console.log(
      `Packed ${ff.count} firefox files into ${path.relative(rootDir, ff.outputPath)} (${ff.byteLength} bytes)`
    );
  };

  run().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
