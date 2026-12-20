import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";

const rootDir = process.cwd();
const extensionDir = path.join(rootDir, "extension");
const outputZipPath = path.join(
  rootDir,
  "public",
  "downloads",
  "briefready-extension.zip"
);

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
  return files.sort((a, b) => a.relPosix.localeCompare(b.relPosix));
}

async function main() {
  const zip = new JSZip();
  const files = collectFiles(extensionDir, extensionDir);
  for (const file of files) {
    const data = fs.readFileSync(file.fullPath);
    zip.file(file.relPosix, data, { unixPermissions: "644" });
  }
  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 9 },
    platform: "UNIX",
  });
  fs.mkdirSync(path.dirname(outputZipPath), { recursive: true });
  fs.writeFileSync(outputZipPath, buffer);
  console.log(
    `Packed ${files.length} files into ${path.relative(rootDir, outputZipPath)} (${buffer.byteLength} bytes)`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
