import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";

// Fixed UTC timestamp ensures identical ZIP header bytes across every timezone and OS.
const FIXED_ZIP_DATE = new Date("2026-01-01T00:00:00.000Z");
const TEXT_EXTENSIONS = new Set([".js", ".json", ".html", ".css", ".md", ".svg"]);

const rootDir = process.cwd();
const extensionDir = path.join(rootDir, "extension");
const defaultOutputZipPath = path.join(
  rootDir,
  "public",
  "downloads",
  "briefready-extension.zip"
);

function compareCodeUnits(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function collectFiles(dir, baseDir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name === ".DS_Store" || entry.name === "Thumbs.db") continue;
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

function readNormalizedEntryData(fullPath) {
  const raw = fs.readFileSync(fullPath);
  const ext = path.extname(fullPath).toLowerCase();
  if (!TEXT_EXTENSIONS.has(ext)) return raw;
  // Normalize CRLF -> LF so Windows and Linux/macOS checkouts produce byte-identical ZIPs
  return Buffer.from(raw.toString("utf8").replace(/\r\n/g, "\n"), "utf8");
}

export async function packExtensionZip(outputPath = defaultOutputZipPath) {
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
      dirObj.unixPermissions = "755";
    }
  }

  for (const file of files) {
    const data = readNormalizedEntryData(file.fullPath);
    zip.file(file.relPosix, data, {
      date: FIXED_ZIP_DATE,
      unixPermissions: "644",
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
  return { count: files.length, byteLength: buffer.byteLength, outputPath };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

if (isDirectRun) {
  const target = process.argv[2]
    ? path.resolve(process.argv[2])
    : defaultOutputZipPath;
  packExtensionZip(target)
    .then(({ count, byteLength, outputPath }) => {
      console.log(
        `Packed ${count} files into ${path.relative(rootDir, outputPath)} (${byteLength} bytes)`
      );
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
