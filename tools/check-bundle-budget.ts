import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const MAX_JS_GZIP_BYTES = 350 * 1024;
const BYTES_PER_KB = 1024;

function listJsFiles(dir: string): readonly string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      results.push(...listJsFiles(fullPath));
      continue;
    }
    if (extname(entry) === ".js" && entry !== "sw.js") {
      results.push(fullPath);
    }
  }
  return results;
}

/** Verifies shipped client JS stays within the 350 KB gzip budget for the V6 feature & content expansion. */
export function checkBundleBudget(): void {
  const distDir = resolve(process.cwd(), "dist");
  if (!existsSync(distDir)) {
    throw new Error("dist/ does not exist. Run npm run build before checking bundle budget.");
  }

  const jsFiles = listJsFiles(distDir);
  if (jsFiles.length === 0) {
    throw new Error("No shipped .js bundles found in dist/.");
  }

  let totalGzipBytes = 0;
  for (const filePath of jsFiles) {
    const content = readFileSync(filePath);
    const gzipBytes = gzipSync(content, { level: 9 }).byteLength;
    totalGzipBytes += gzipBytes;
    const label = relative(distDir, filePath);
    console.log(
      `[check:budget] ${label}: ${(gzipBytes / BYTES_PER_KB).toFixed(2)} KB gzip (${String(gzipBytes)} B)`,
    );
  }

  const totalKb = (totalGzipBytes / BYTES_PER_KB).toFixed(2);
  const limitKb = (MAX_JS_GZIP_BYTES / BYTES_PER_KB).toFixed(0);
  if (totalGzipBytes > MAX_JS_GZIP_BYTES) {
    throw new Error(`JS bundle budget exceeded: ${totalKb} KB gzip > ${limitKb} KB limit.`);
  }
  console.log(`[check:budget] PASS: ${totalKb} KB gzip <= ${limitKb} KB gzip budget.`);
}

checkBundleBudget();
