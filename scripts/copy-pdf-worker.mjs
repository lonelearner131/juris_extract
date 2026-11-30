import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const srcCandidates = [
  path.join(root, "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs"),
  path.join(root, "node_modules", "pdfjs-dist", "legacy", "build", "pdf.worker.min.mjs"),
];

const targetDir = path.join(root, "public");
const targetFile = path.join(targetDir, "pdf.worker.min.mjs");

const source = srcCandidates.find((p) => fs.existsSync(p));
if (!source) {
  console.warn("pdf.worker.min.mjs not found in node_modules/pdfjs-dist; skipping copy.");
  process.exit(0);
}

fs.mkdirSync(targetDir, { recursive: true });
fs.copyFileSync(source, targetFile);
console.log(`Copied pdfjs worker to ${targetFile}`);
