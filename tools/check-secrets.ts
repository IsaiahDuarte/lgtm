import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "coverage",
  "playwright-report",
  "test-results",
]);

const IGNORED_FILES = new Set(["package-lock.json", "tools/check-secrets.ts"]);

const FORBIDDEN_FILENAMES: readonly RegExp[] = [
  /^\.env(\..+)?$/,
  /^\.dev\.vars$/,
  /^keys\.txt$/,
  /\.(pem|key|p12|pfx)$/,
  /^id_(rsa|ed25519)$/,
];

const SECRET_PATTERNS: readonly { readonly name: string; readonly regex: RegExp }[] = [
  { name: "AWS Access Key", regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "GitHub PAT", regex: /\b(ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{20,})\b/ },
  { name: "Slack Token", regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
  { name: "API Secret Key", regex: /\bsk-[A-Za-z0-9]{24,}\b/ },
  { name: "Private Key Block", regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

function collectFiles(rootDir: string, currentDir: string, out: string[]): void {
  for (const entry of readdirSync(currentDir)) {
    const fullPath = join(currentDir, entry);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      if (!IGNORED_DIRS.has(entry)) collectFiles(rootDir, fullPath, out);
      continue;
    }
    const relPath = relative(rootDir, fullPath).replaceAll("\\", "/");
    if (!IGNORED_FILES.has(relPath)) out.push(fullPath);
  }
}

function scanFile(rootDir: string, filePath: string): readonly string[] {
  const relPath = relative(rootDir, filePath).replaceAll("\\", "/");
  const name = basename(filePath);
  const findings: string[] = [];

  for (const pattern of FORBIDDEN_FILENAMES) {
    if (pattern.test(name)) {
      findings.push(`forbidden secret file: ${relPath}`);
    }
  }

  const content = readFileSync(filePath, "utf8");
  for (const rule of SECRET_PATTERNS) {
    if (rule.regex.test(content)) {
      findings.push(`${rule.name} pattern matched in ${relPath}`);
    }
  }
  return findings;
}

/** Scans the repository tree for forbidden secret files and unencrypted secret patterns. */
export function checkSecrets(rootDir: string = process.cwd()): void {
  const files: string[] = [];
  collectFiles(rootDir, rootDir, files);

  const findings: string[] = [];
  for (const filePath of files) {
    findings.push(...scanFile(rootDir, filePath));
  }

  if (findings.length > 0) {
    throw new Error(`Secret scan failed:\n${findings.map((item) => `  - ${item}`).join("\n")}`);
  }
  console.log(`[check:secrets] PASS: scanned ${String(files.length)} files with 0 findings.`);
}

checkSecrets(resolve(import.meta.dirname, ".."));
